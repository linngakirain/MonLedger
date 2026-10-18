import { createHash } from 'crypto'
import type { RequestHandler } from 'express'
import { findUserByUserId } from '#src/utils/user/findUser'

export const injectUser: RequestHandler = async (req, _, next) => {
  try {
    const cookie = req.signedCookies['__Host-session']
    if (!cookie) {
      return next()
    }

    const db = req.app.locals.db
    const hash = createHash('sha256').update(cookie).digest('hex')
    const result = await db.query(
      'SELECT user_id FROM sessions WHERE session_id_hash = $1 AND expires_at > now()',
      [hash],
    )
    const sessionInfo = result.rows[0]
    if (!sessionInfo) {
      return next()
    }

    const user = await findUserByUserId(db, sessionInfo['user_id'])
    if (user == null) {
      return next()
    }

    req.user = user
    next()
  } catch (err) {
    next(err)
  }
}
