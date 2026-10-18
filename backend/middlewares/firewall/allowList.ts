import type { RequestHandler } from 'express'
import { reject } from '../reject.ts'

export function allowList(allowedIps: string[]): RequestHandler {
  return (req, res, next) => {
    const ip = req.ip
    if (ip == null) {
      return reject(res)
    }
    if (!allowedIps.includes(ip)) {
      return reject(res)
    }

    next()
  }
}
