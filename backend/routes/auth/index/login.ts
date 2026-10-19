import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { findUserAuthByUsername } from '#src/utils/user/findUser'
import type { UserPostAuthRequest } from '@monledger/shared/schema/index'
import { verify } from 'node-argon2'
import { type Response } from 'express'
import { StatusCode } from '@monledger/shared/types/statusCode'

async function isPasswordCorrect(hash: string, password: string) {
  try {
    return await verify({ hash, password })
  } catch {
    return false
  }
}

export async function login(
  req: ValidatedRequest<UserPostAuthRequest>,
  res: Response,
) {
  const db = req.app.locals.db
  const user = await findUserAuthByUsername(db, req.body.username)

  if (
    user == null ||
    !(await isPasswordCorrect(user.passwordHash, req.body.password))
  ) {
    return reject(res)
  }

  res.status(StatusCode.OK).json({
    userId: user.userId,
    username: user.username,
    role: user.role,
  })
}
