import { StatusCode } from '@monledger/shared/types/statusCode'
import type { Response } from 'express'

export function reject(res: Response) {
  return res.sendStatus(StatusCode.Forbidden)
}
