import type { Response } from 'express'
import type { Wallet, WalletPost } from '@monledger/shared/schema/index'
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
              WHERE t.user_id = w.user_id AND t.account = w.name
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
    if (
      typeof error === 'object' &&
      error != null &&
      'code' in error &&
      error.code === '23505'
    ) {
      return res.sendStatus(StatusCode.Conflict)
    }
    throw error
  }
}
