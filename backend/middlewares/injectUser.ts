import type { RequestHandler } from 'express'
import { findUserByUserId } from '#src/utils/user/findUser'
import { readSessionToken } from '#src/utils/user/sessionToken'

export const injectUser: RequestHandler = async (req, _, next) => {
  try {
    const token = req.cookies['__Host-session']
    if (typeof token !== 'string' || token.length === 0) {
      return next()
    }

    let userId: number | null
    try {
      userId = await readSessionToken(token)
    } catch {
      return next()
    }
    if (userId == null) {
      return next()
    }

    const user = await findUserByUserId(req.app.locals.db, userId)
    if (user == null) {
      return next()
    }

    req.user = user
    next()
  } catch (err) {
    next(err)
  }
}
