import { StatusCode } from '@monledger/shared/types/statusCode'
import type { ErrorRequestHandler } from 'express'
import { reject } from './reject.ts'

export const globalErrorHandler: ErrorRequestHandler = (
  err,
  req,
  res,
  _next,
) => {
  if (req.user == null) {
    console.error(err)
    return reject(res)
  }

  const code = err.statusCode || StatusCode.InternalServerError

  if (err.message) {
    return res.status(code).json(err.message)
  }

  res.sendStatus(code)
}
