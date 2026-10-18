import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { findUserAuthByUsername } from '#src/utils/user/findUser'
import type { UserPostAuthRequest } from '@monledger/shared/schema/index'
import { verify } from 'node-argon2'
import { randomUUID, createHash } from 'node:crypto'
import { type Response } from 'express'
import { StatusCode } from '@monledger/shared/types/statusCode'

async function isPasswordCorrect(hash: string, password: string) {
  try {
    return await verify({ hash, password })
  } catch {
    return false
  }
}

function generateCookieKey() {
  const value = randomUUID()
  const hash = createHash('sha256').update(value).digest('hex')

  return { value, hash }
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

  const { value, hash } = generateCookieKey()
  const sessionWindow = req.app.locals.SESSION_WINDOW
  await db.query(
    'INSERT INTO sessions(session_id_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))',
    [hash, user.userId, sessionWindow],
  )

  res.cookie('__Host-session', value, {
    maxAge: sessionWindow * 1000,
    signed: true,
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
  })
  res.sendStatus(StatusCode.OK)
}
