import type { Pool, PoolClient } from 'pg'
import type { Response } from 'express'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { reject } from '#src/middlewares/reject'

export async function listCategories(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const rows = await req.app.locals.db.query(
    `SELECT name FROM categories WHERE user_id = $1 ORDER BY name`,
    [req.user.userId],
  )
  res.json(rows.rows.map((row) => row.name as string))
}

export async function saveCategory(
  db: Pool | PoolClient,
  userId: number,
  name: string,
) {
  await db.query(
    `INSERT INTO categories(user_id, name) VALUES ($1, $2)
     ON CONFLICT (user_id, name) DO NOTHING`,
    [userId, name],
  )
}
