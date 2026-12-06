import type { Response } from 'express'
import type { Pool, PoolClient } from 'pg'
import type {
  Direction,
  Transaction,
  TransactionPost,
} from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { toAmount } from '#src/utils/money/toAmount'
import { categoryForRemark } from '../../../shared/ledger/categoryRule.ts'
import { categoryMatchesDirection } from './categories.ts'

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
  return `${value.slice(0, 10)} ${value.slice(11)}:00`
}

function parseEntryId(value: string | undefined) {
  if (value == null || !/^\d+$/.test(value)) {
    return null
  }
  const entryId = Number(value)
  if (!Number.isSafeInteger(entryId) || entryId < 1) {
    return null
  }
  return entryId
}

function postingLines(
  direction: Direction,
  category: string,
  walletId: number,
  walletName: string,
  amount: string,
) {
  const categoryAccount =
    direction === 'out' ? `${category} expense` : `${category} income`
  const categoryLine = {
    account: categoryAccount,
    debit: direction === 'out' ? amount : '0.00',
    credit: direction === 'out' ? '0.00' : amount,
    walletId: null,
  }
  const walletLine = {
    account: walletName,
    debit: direction === 'out' ? '0.00' : amount,
    credit: direction === 'out' ? amount : '0.00',
    walletId,
  }
  return [categoryLine, walletLine]
}

class RequestStatus extends Error {
  statusCode: number

  constructor(statusCode: number) {
    super()
    this.statusCode = statusCode
  }
}

async function withTransaction(
  db: Pool,
  res: Response,
  run: (client: PoolClient) => Promise<void>,
) {
  const client = await db.connect()
  let destroy = false
  try {
    await client.query('BEGIN')
    await run(client)
    await client.query('COMMIT')
    res.sendStatus(StatusCode.OK)
  } catch (error) {
    let rollbackFailed = false
    try {
      await client.query('ROLLBACK')
    } catch {
      rollbackFailed = true
    }
    if (error instanceof RequestStatus && !rollbackFailed) {
      res.sendStatus(error.statusCode)
      return
    }
    destroy = true
    throw error
  } finally {
    client.release(destroy)
  }
}

async function lockEntry(client: PoolClient, entryId: number) {
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
    `transaction:${entryId}`,
  ])
}

async function lockedWalletName(
  client: PoolClient,
  walletId: number,
  userId: number,
) {
  const wallet = await client.query(
    'SELECT name FROM wallets WHERE wallet_id = $1 AND user_id = $2 FOR UPDATE',
    [walletId, userId],
  )
  if (wallet.rowCount !== 1) {
    return null
  }
  return wallet.rows[0].name as string
}

async function storedCategory(
  client: PoolClient,
  userId: number,
  remark: string,
  category: string,
) {
  const rows = await client.query(
    'SELECT keyword, category FROM category_rules WHERE user_id = $1',
    [userId],
  )
  const rules = rows.rows.map((row) => ({
    keyword: String(row.keyword),
    category: String(row.category),
  }))
  return categoryForRemark(remark, rules) ?? category
}

async function insertPosting(
  client: PoolClient,
  userId: number,
  entryId: number,
  ts: string,
  category: string,
  remark: string,
  lines: {
    account: string
    debit: string
    credit: string
    walletId: number | null
  }[],
) {
  for (const line of lines) {
    await client.query(
      `INSERT INTO transactions(entry_id, user_id, wallet_id, ts, account, debit, credit, category, remark)
       VALUES ($1, $2, $3, $4::timestamp, $5, $6, $7, $8, $9)`,
      [
        entryId,
        userId,
        line.walletId,
        ts,
        line.account,
        line.debit,
        line.credit,
        category,
        remark,
      ],
    )
  }
}

function parseWalletQuery(value: unknown) {
  if (value == null) {
    return null
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return undefined
  }
  const walletId = Number(value)
  if (!Number.isSafeInteger(walletId) || walletId < 1) {
    return undefined
  }
  return walletId
}

function parseAllQuery(value: unknown) {
  if (value == null) {
    return false
  }
  if (value === '1') {
    return true
  }
  return undefined
}

export async function listTransactions(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const walletId = parseWalletQuery(req.query.walletId)
  const all = parseAllQuery(req.query.all)
  if (
    walletId === undefined ||
    all === undefined ||
    (all && walletId != null)
  ) {
    return res.sendStatus(StatusCode.BadRequest)
  }
  if (walletId != null) {
    const wallet = await req.app.locals.db.query(
      'SELECT wallet_id FROM wallets WHERE wallet_id = $1 AND user_id = $2',
      [walletId, req.user.userId],
    )
    if (wallet.rowCount !== 1) {
      return res.sendStatus(StatusCode.NotFound)
    }
  }

  const rows = await req.app.locals.db.query(
    `SELECT t.transaction_id, t.entry_id, t.wallet_id, to_char(t.ts, 'YYYYMMDDHH24MI') AS ts, w.name AS account, t.debit, t.credit, t.category, t.remark
     FROM transactions t
     JOIN wallets w ON w.wallet_id = t.wallet_id
     WHERE t.user_id = $1
       AND ($2::integer IS NULL OR t.wallet_id = $2)
     ORDER BY t.ts DESC, t.transaction_id DESC
     LIMIT CASE WHEN $2::integer IS NULL AND $3 = false THEN 50 ELSE NULL END`,
    [req.user.userId, walletId, all],
  )

  const transactions: Transaction[] = rows.rows.map((row) => ({
    transactionId: Number(row.transaction_id),
    entryId: Number(row.entry_id),
    walletId: Number(row.wallet_id),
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

  const userId = req.user.userId
  const amount = toAmount(req.body.amount)
  const ts = parseTimestamp(req.body.ts)
  if (amount == null || ts == null) {
    return res.sendStatus(StatusCode.BadRequest)
  }

  await withTransaction(req.app.locals.db, res, async (client) => {
    const name = await lockedWalletName(client, req.body.walletId, userId)
    if (name == null) {
      throw new RequestStatus(StatusCode.NotFound)
    }
    const entry = await client.query(
      `SELECT nextval('transaction_entry_id_seq') AS entry_id`,
    )
    const category = await storedCategory(
      client,
      userId,
      req.body.remark,
      req.body.category,
    )
    if (
      !(await categoryMatchesDirection(
        client,
        userId,
        category,
        req.body.direction,
      ))
    ) {
      throw new RequestStatus(StatusCode.BadRequest)
    }
    await insertPosting(
      client,
      userId,
      Number(entry.rows[0].entry_id),
      ts,
      category,
      req.body.remark,
      postingLines(
        req.body.direction,
        category,
        req.body.walletId,
        name,
        amount,
      ),
    )
  })
}

export async function updateTransaction(
  req: ValidatedRequest<TransactionPost, { entryId: string }>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const userId = req.user.userId
  const entryId = parseEntryId(req.params.entryId)
  const amount = toAmount(req.body.amount)
  const ts = parseTimestamp(req.body.ts)
  if (entryId == null || amount == null || ts == null) {
    return res.sendStatus(StatusCode.BadRequest)
  }

  await withTransaction(req.app.locals.db, res, async (client) => {
    await lockEntry(client, entryId)
    const existing = await client.query(
      `SELECT transaction_id, wallet_id
       FROM transactions
       WHERE user_id = $1 AND entry_id = $2
       FOR UPDATE`,
      [userId, entryId],
    )
    if (existing.rowCount === 0) {
      throw new RequestStatus(StatusCode.NotFound)
    }
    const walletRows = existing.rows.filter((row) => row.wallet_id != null)
    const categoryRows = existing.rows.filter((row) => row.wallet_id == null)
    if (
      existing.rowCount !== 2 ||
      walletRows.length !== 1 ||
      categoryRows.length !== 1
    ) {
      throw new RequestStatus(StatusCode.InternalServerError)
    }
    const walletRow = walletRows[0]
    const categoryRow = categoryRows[0]

    const name = await lockedWalletName(client, req.body.walletId, userId)
    if (name == null) {
      throw new RequestStatus(StatusCode.BadRequest)
    }
    const category = await storedCategory(
      client,
      userId,
      req.body.remark,
      req.body.category,
    )
    if (
      !(await categoryMatchesDirection(
        client,
        userId,
        category,
        req.body.direction,
      ))
    ) {
      throw new RequestStatus(StatusCode.BadRequest)
    }

    const lines = postingLines(
      req.body.direction,
      category,
      req.body.walletId,
      name,
      amount,
    )
    const posted = [
      { transactionId: categoryRow.transaction_id, line: lines[0] },
      { transactionId: walletRow.transaction_id, line: lines[1] },
    ]
    for (const row of posted) {
      await client.query(
        `UPDATE transactions
         SET wallet_id = $1, ts = $2::timestamp, account = $3, debit = $4, credit = $5, category = $6, remark = $7
         WHERE transaction_id = $8 AND user_id = $9`,
        [
          row.line.walletId,
          ts,
          row.line.account,
          row.line.debit,
          row.line.credit,
          category,
          req.body.remark,
          row.transactionId,
          userId,
        ],
      )
    }
  })
}

export async function deleteTransaction(
  req: ValidatedRequest<unknown, { entryId: string }>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const userId = req.user.userId
  const entryId = parseEntryId(req.params.entryId)
  if (entryId == null) {
    return res.sendStatus(StatusCode.BadRequest)
  }

  await withTransaction(req.app.locals.db, res, async (client) => {
    await lockEntry(client, entryId)
    const deleted = await client.query(
      'DELETE FROM transactions WHERE user_id = $1 AND entry_id = $2',
      [userId, entryId],
    )
    if (deleted.rowCount === 0) {
      throw new RequestStatus(StatusCode.NotFound)
    }
    if (deleted.rowCount !== 2) {
      throw new RequestStatus(StatusCode.InternalServerError)
    }
  })
}
