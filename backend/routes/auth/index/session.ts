import { createHash, randomUUID } from 'node:crypto'
import type { Response } from 'express'
import type { Pool } from 'pg'
import { StatusCode } from '@monledger/shared/types/statusCode'

export async function openSession(
  db: Pool,
  userId: number,
  sessionWindow: number,
  res: Response,
) {
  const value = randomUUID()
  const hash = createHash('sha256').update(value).digest('hex')

  await db.query(
    'INSERT INTO sessions(session_id_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))',
    [hash, userId, sessionWindow],
  )

  res.cookie('__Host-session', value, {
    maxAge: sessionWindow * 1000,
    signed: true,
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
  })
  res.sendStatus(StatusCode.OK)
}
