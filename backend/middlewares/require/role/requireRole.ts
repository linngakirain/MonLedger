import type { RequestHandler } from 'express'
import type { UserRole } from '@monledger/shared/schema/index'
import { reject } from '../../reject.ts'

export function requireRole(allowedRoles: UserRole[]): RequestHandler {
  return (req, res, next) => {
    if (req.user == null) {
      return reject(res)
    }

    if (!allowedRoles.includes(req.user.role)) {
      return reject(res)
    }
    next()
  }
}
