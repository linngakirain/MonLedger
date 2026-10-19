import type { Response } from 'express'
import type {
  Wallet,
  WalletPatch,
  WalletPost,
} from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { reject } from '#src/middlewares/reject'

export async function listWallets(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const rows = await req.app.locals.db.query(
    `SELECT w.wallet_id, w.name,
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

  const wallets: Wallet[] = rows.rows.map((row) => ({
    walletId: Number(row.wallet_id),
    name: row.name,
    balance: Math.round(Number(row.balance) * 100) / 100,
  }))
  res.json(wallets)
}

export async function createWallet(
  req: ValidatedRequest<WalletPost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  try {
    const inserted = await req.app.locals.db.query(
      'INSERT INTO wallets(user_id, name) VALUES ($1, $2) RETURNING wallet_id',
      [req.user.userId, req.body.name],
    )
    const wallet: Wallet = {
      walletId: Number(inserted.rows[0].wallet_id),
      name: req.body.name,
      balance: 0,
    }
    res.status(StatusCode.OK).json(wallet)
  } catch (error) {
    if (isUniqueViolation(error)) {
      return res.sendStatus(StatusCode.Conflict)
    }
    throw error
  }
}

function isUniqueViolation(error: unknown) {
  return (
    typeof error === 'object' &&
    error != null &&
    'code' in error &&
    error.code === '23505'
  )
}

export async function renameWallet(
  req: ValidatedRequest<WalletPatch>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  try {
    const updated = await req.app.locals.db.query(
      'UPDATE wallets SET name = $1 WHERE wallet_id = $2 AND user_id = $3',
      [req.body.name, req.body.walletId, req.user.userId],
    )
    if (updated.rowCount !== 1) {
      return res.sendStatus(StatusCode.NotFound)
    }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return res.sendStatus(StatusCode.Conflict)
    }
    throw error
  }

  res.sendStatus(StatusCode.OK)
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
    if (
      typeof error === 'object' &&
      error != null &&
      'code' in error &&
      error.code === '23503'
    ) {
      return res.sendStatus(StatusCode.Conflict)
    }
    throw error
  }

  res.sendStatus(StatusCode.OK)
}
