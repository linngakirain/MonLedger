import type { Response } from 'express'
import type {
  Wallet,
  WalletPatch,
  WalletPost,
} from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { reject } from '#src/middlewares/reject'
import { isForeignKeyViolation } from '#src/utils/database/postgresError'
import { convertAmount, unitRate } from './rates.ts'

export async function listWallets(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const rows = await req.app.locals.db.query(
    `SELECT w.wallet_id, w.name, w.currency,
            COALESCE((
              SELECT SUM(t.debit - t.credit)
              FROM transactions t
              WHERE t.wallet_id = w.wallet_id
            ), 0) AS balance
     FROM wallets w
     WHERE w.user_id = $1
     ORDER BY w.wallet_id`,
    [req.user.userId],
  )

  const display = await req.app.locals.db.query(
    'SELECT display_currency FROM users WHERE user_id = $1',
    [req.user.userId],
  )
  const displayCurrency =
    (display.rows[0]?.display_currency as string | null) ?? 'HKD'
  const wallets: Wallet[] = []
  for (const row of rows.rows) {
    const balance = Math.round(Number(row.balance) * 100) / 100
    const currency = (row.currency as string | null) || 'HKD'
    wallets.push({
      walletId: Number(row.wallet_id),
      name: row.name,
      balance,
      currency,
      displayBalance: await convertAmount(balance, currency, displayCurrency),
    })
  }
  res.json(wallets)
}

export async function createWallet(
  req: ValidatedRequest<WalletPost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const inserted = await req.app.locals.db.query(
    'INSERT INTO wallets(user_id, name, currency) VALUES ($1, $2, $3) RETURNING wallet_id',
    [req.user.userId, req.body.name, req.body.currency],
  )
  const wallet: Wallet = {
    walletId: Number(inserted.rows[0].wallet_id),
    name: req.body.name,
    balance: 0,
    currency: req.body.currency,
    displayBalance: 0,
  }
  res.status(StatusCode.OK).json(wallet)
}

export async function renameWallet(
  req: ValidatedRequest<WalletPatch>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const client = await req.app.locals.db.connect()
  let destroy = false
  try {
    await client.query('BEGIN')
    const locked = await client.query(
      'SELECT currency FROM wallets WHERE wallet_id = $1 AND user_id = $2 FOR UPDATE',
      [req.body.walletId, req.user.userId],
    )
    if (locked.rowCount !== 1) {
      await client.query('ROLLBACK')
      return res.sendStatus(StatusCode.NotFound)
    }

    const previous = String(locked.rows[0].currency)
    let removed = 0
    if (previous !== req.body.currency) {
      const rate = await unitRate(previous, req.body.currency)
      if (rate == null) {
        await client.query('ROLLBACK')
        return res.sendStatus(StatusCode.ServiceUnavailable)
      }
      const deleted = await client.query(
        `WITH doomed AS (
           SELECT entry_id
           FROM transactions
           WHERE wallet_id = $3
             AND user_id = $2
             AND ROUND(GREATEST(debit, credit) * $1::numeric, 2) = 0
         )
         DELETE FROM transactions
         WHERE user_id = $2
           AND entry_id IN (SELECT entry_id FROM doomed)
         RETURNING entry_id`,
        [String(rate), req.user.userId, req.body.walletId],
      )
      removed = new Set(deleted.rows.map((row) => Number(row.entry_id))).size
      await client.query(
        `UPDATE transactions
         SET debit = ROUND(debit * $1::numeric, 2),
             credit = ROUND(credit * $1::numeric, 2)
         WHERE user_id = $2
           AND entry_id IN (
             SELECT entry_id
             FROM transactions
             WHERE wallet_id = $3 AND user_id = $2
           )`,
        [String(rate), req.user.userId, req.body.walletId],
      )
    }

    const updated = await client.query(
      'UPDATE wallets SET name = $1, currency = $2 WHERE wallet_id = $3 AND user_id = $4',
      [req.body.name, req.body.currency, req.body.walletId, req.user.userId],
    )
    if (updated.rowCount !== 1) {
      await client.query('ROLLBACK')
      return res.sendStatus(StatusCode.NotFound)
    }
    await client.query('COMMIT')
    res.status(StatusCode.OK).json({ removed })
    return
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      destroy = true
    }
    throw error
  } finally {
    client.release(destroy)
  }
}

export async function deleteWallet(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const value = req.query.walletId
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return res.sendStatus(StatusCode.BadRequest)
  }
  const walletId = Number(value)
  if (!Number.isSafeInteger(walletId) || walletId < 1) {
    return res.sendStatus(StatusCode.BadRequest)
  }

  const used = await req.app.locals.db.query(
    'SELECT 1 FROM transactions WHERE wallet_id = $1 AND user_id = $2 LIMIT 1',
    [walletId, req.user.userId],
  )
  if (used.rowCount !== 0) {
    return res.sendStatus(StatusCode.Conflict)
  }

  try {
    const deleted = await req.app.locals.db.query(
      'DELETE FROM wallets WHERE wallet_id = $1 AND user_id = $2',
      [walletId, req.user.userId],
    )
    if (deleted.rowCount !== 1) {
      return res.sendStatus(StatusCode.NotFound)
    }
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      return res.sendStatus(StatusCode.Conflict)
    }
    throw error
  }

  res.sendStatus(StatusCode.OK)
}
