import { reject } from '#src/middlewares/reject'
import { createHash } from 'node:crypto'
import { type Request, type Response } from 'express'
import { StatusCode } from '@monledger/shared/types/statusCode'

export async function logout(req: Request, res: Response) {
  const db = req.app.locals.db
  const cookie = req.signedCookies['__Host-session']
  if (req.user == null || typeof cookie !== 'string') {
    return reject(res)
  }

  const hash = createHash('sha256').update(cookie).digest('hex')
  await db.query('DELETE FROM sessions WHERE session_id_hash = $1', [hash])

  res.cookie('__Host-session', '', {
    maxAge: 0,
    signed: true,
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
  })
  res.sendStatus(StatusCode.OK)
}
