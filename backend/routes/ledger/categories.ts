import type { Pool, PoolClient } from 'pg'
import type { Response } from 'express'
import type {
  Category,
  CategoryKind,
  CategoryPatch,
  CategoryPost,
  Direction,
} from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { isUniqueViolation } from '#src/utils/database/postgresError'
import { reject } from '#src/middlewares/reject'
import {
  DEFAULT_CATEGORIES,
  kindForDirection,
} from '../../../shared/ledger/categories.ts'

export async function ensureDefaultCategories(
  db: Pool | PoolClient,
  userId: number,
) {
  for (const item of DEFAULT_CATEGORIES) {
    await db.query(
      `INSERT INTO categories(user_id, name, kind) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, name) DO NOTHING`,
      [userId, item.name, item.kind],
    )
    await db.query(
      `UPDATE categories
       SET kind = $3
       WHERE user_id = $1 AND name = $2 AND kind IS DISTINCT FROM $3`,
      [userId, item.name, item.kind],
    )
  }
}

export async function categoryExists(
  db: Pool | PoolClient,
  userId: number,
  name: string,
) {
  const result = await db.query(
    'SELECT 1 FROM categories WHERE user_id = $1 AND name = $2 LIMIT 1',
    [userId, name],
  )
  return (result.rowCount ?? 0) > 0
}

export async function categoryKind(
  db: Pool | PoolClient,
  userId: number,
  name: string,
): Promise<CategoryKind | null> {
  const result = await db.query(
    'SELECT kind FROM categories WHERE user_id = $1 AND name = $2 LIMIT 1',
    [userId, name],
  )
  const kind = result.rows[0]?.kind
  return kind === 'income' || kind === 'expense' ? kind : null
}

export async function categoryMatchesDirection(
  db: Pool | PoolClient,
  userId: number,
  name: string,
  direction: Direction,
) {
  const kind = await categoryKind(db, userId, name)
  if (kind == null) {
    return false
  }
  return kind === kindForDirection(direction)
}

export async function listCategories(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  await ensureDefaultCategories(req.app.locals.db, req.user.userId)
  const rows = await req.app.locals.db.query(
    `SELECT name, kind FROM categories
     WHERE user_id = $1
     ORDER BY kind DESC, name`,
    [req.user.userId],
  )
  const body: Category[] = rows.rows.map((row) => ({
    name: String(row.name),
    kind: row.kind === 'income' ? 'income' : 'expense',
  }))
  res.json(body)
}

export async function createCategory(
  req: ValidatedRequest<CategoryPost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  try {
    await req.app.locals.db.query(
      `INSERT INTO categories(user_id, name, kind) VALUES ($1, $2, $3)`,
      [req.user.userId, req.body.name, req.body.kind],
    )
  } catch (error) {
    if (isUniqueViolation(error)) {
      return res
        .status(StatusCode.Conflict)
        .json({ message: 'That category already exists.' })
    }
    throw error
  }
  res.sendStatus(StatusCode.OK)
}

export async function updateCategories(
  req: ValidatedRequest<CategoryPatch>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  const userId = req.user.userId
  for (const item of req.body.items) {
    const updated = await req.app.locals.db.query(
      `UPDATE categories
       SET kind = $3
       WHERE user_id = $1 AND name = $2`,
      [userId, item.name, item.kind],
    )
    if (updated.rowCount !== 1) {
      return res.sendStatus(StatusCode.NotFound)
    }
  }
  res.sendStatus(StatusCode.OK)
}

export async function deleteCategory(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  const value = req.query.name
  if (typeof value !== 'string' || value.trim().length < 1) {
    return res.sendStatus(StatusCode.BadRequest)
  }
  const name = value.trim()
  const rules = await req.app.locals.db.query(
    `SELECT 1 FROM category_rules
     WHERE user_id = $1 AND category = $2
     LIMIT 1`,
    [req.user.userId, name],
  )
  if ((rules.rowCount ?? 0) > 0) {
    return res.status(StatusCode.Conflict).json({
      message: 'Remove keyword rules that use this category first.',
    })
  }
  const deleted = await req.app.locals.db.query(
    'DELETE FROM categories WHERE user_id = $1 AND name = $2',
    [req.user.userId, name],
  )
  if (deleted.rowCount !== 1) {
    return res.sendStatus(StatusCode.NotFound)
  }
  res.sendStatus(StatusCode.OK)
}
