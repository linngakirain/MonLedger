import { hash } from 'node-argon2'
import type { Response } from 'express'
import type { UserPostAuthRequest } from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { findUserAuthByUsername } from '#src/utils/user/findUser'
import { openSession } from './session.ts'

export async function signup(
  req: ValidatedRequest<UserPostAuthRequest>,
  res: Response,
) {
  const db = req.app.locals.db
  const existing = await findUserAuthByUsername(db, req.body.username)
  if (existing != null) {
    return res.sendStatus(StatusCode.Conflict)
  }

  const passwordHash = await hash(req.body.password)
  let userId: number
  try {
    const inserted = await db.query(
      'INSERT INTO users(username, password_hash, role) VALUES ($1, $2, $3) RETURNING user_id',
      [req.body.username, passwordHash, 'basic'],
    )
    userId = inserted.rows[0]['user_id']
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

  await openSession(db, userId, req.app.locals.SESSION_WINDOW, res)
}
