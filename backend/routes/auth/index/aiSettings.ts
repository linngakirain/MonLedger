import type { Response } from 'express'
import type { Request } from 'express'
import type { AiSettingsPut } from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import {
  getUserGenaiSettings,
  saveUserGenaiSettings,
} from '#src/utils/genai/userGenai'

export async function getAiSettings(req: Request, res: Response) {
  if (req.user == null) {
    return reject(res)
  }
  const settings = await getUserGenaiSettings(
    req.app.locals.db,
    req.user.userId,
  )
  return res.status(StatusCode.OK).json(settings)
}

export async function putAiSettings(
  req: ValidatedRequest<AiSettingsPut>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  await saveUserGenaiSettings(req.app.locals.db, req.user.userId, {
    model: req.body.model,
    apiKey: req.body.apiKey,
  })
  const settings = await getUserGenaiSettings(
    req.app.locals.db,
    req.user.userId,
  )
  return res.status(StatusCode.OK).json(settings)
}
