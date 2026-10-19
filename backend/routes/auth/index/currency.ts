import type { Response } from 'express'
import type { DisplayCurrency } from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { reject } from '#src/middlewares/reject'

export async function updateDisplayCurrency(
  req: ValidatedRequest<DisplayCurrency>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  await req.app.locals.db.query(
    'UPDATE users SET display_currency = $1 WHERE user_id = $2',
    [req.body.currency, req.user.userId],
  )
  res.sendStatus(StatusCode.OK)
}
