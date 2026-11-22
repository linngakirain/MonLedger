import argon2 from 'argon2'
import type { Response } from 'express'
import type { UserPostAuthRequest } from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { isUniqueViolation } from '#src/utils/database/postgresError'
import { findUserAuthByUsername } from '#src/utils/user/findUser'

export async function signup(
  req: ValidatedRequest<UserPostAuthRequest>,
  res: Response,
) {
  const db = req.app.locals.db
  const existing = await findUserAuthByUsername(db, req.body.username)
  if (existing != null) {
    return res.sendStatus(StatusCode.Conflict)
  }

  const passwordHash = await argon2.hash(req.body.password)
  try {
    await db.query(
      'INSERT INTO users(username, password_hash, role) VALUES ($1, $2, $3)',
      [req.body.username, passwordHash, 'basic'],
    )
  } catch (error) {
    if (isUniqueViolation(error)) {
      return res.sendStatus(StatusCode.Conflict)
    }
    throw error
  }

  res.sendStatus(StatusCode.OK)
}
