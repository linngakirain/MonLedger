import type { Response } from 'express'
import type {
  Transaction,
  TransactionPost,
} from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { toAmount } from '#src/utils/money/toAmount'

function money(value: unknown) {
  return Math.round(Number(value) * 100) / 100
}

function parseTimestamp(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return null
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return null
  }
  const pad = (part: number) => String(part).padStart(2, '0')
  const local = `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`
  if (local !== value) {
    return null
  }
  return parsed
}

export async function listTransactions(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const rows = await req.app.locals.db.query(
    `SELECT t.transaction_id, to_char(t.ts, 'YYYYMMDDHH24MI') AS ts, t.account, t.debit, t.credit, t.category, t.remark
     FROM transactions t
     JOIN wallets w ON w.user_id = t.user_id AND w.name = t.account
     WHERE t.user_id = $1
     ORDER BY t.ts DESC, t.transaction_id DESC
     LIMIT 50`,
    [req.user.userId],
  )

  const transactions: Transaction[] = rows.rows.map((row) => ({
    transactionId: Number(row.transaction_id),
    ts: row.ts,
    account: row.account,
    debit: money(row.debit),
    credit: money(row.credit),
    category: row.category,
    remark: row.remark,
  }))
  res.json(transactions)
}

export async function createTransaction(
  req: ValidatedRequest<TransactionPost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const amount = toAmount(req.body.amount)
  const ts = parseTimestamp(req.body.ts)
  if (amount == null || ts == null) {
    return res.sendStatus(StatusCode.BadRequest)
  }

  const wallet = await req.app.locals.db.query(
    'SELECT name FROM wallets WHERE wallet_id = $1 AND user_id = $2',
    [req.body.walletId, req.user.userId],
  )
  if (wallet.rowCount === 0) {
    return res.sendStatus(StatusCode.NotFound)
  }

  const walletName = wallet.rows[0].name as string
  const categoryAccount =
    req.body.direction === 'out'
      ? `${req.body.category} expense`
      : `${req.body.category} income`
  const lines =
    req.body.direction === 'out'
      ? [
          { account: categoryAccount, debit: amount, credit: '0.00' },
          { account: walletName, debit: '0.00', credit: amount },
        ]
      : [
          { account: categoryAccount, debit: '0.00', credit: amount },
          { account: walletName, debit: amount, credit: '0.00' },
        ]

  const client = await req.app.locals.db.connect()
  try {
    await client.query('BEGIN')
    for (const line of lines) {
      await client.query(
        `INSERT INTO transactions(user_id, ts, account, debit, credit, category, remark)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          req.user.userId,
          ts,
          line.account,
          line.debit,
          line.credit,
          req.body.category,
          req.body.remark,
        ],
      )
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  res.sendStatus(StatusCode.OK)
}
