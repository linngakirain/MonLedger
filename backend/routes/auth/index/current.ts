import type { Response } from 'express'
import type { Request } from 'express'
import { reject } from '#src/middlewares/reject'

export function currentSession(req: Request, res: Response) {
  if (req.user == null) {
    return reject(res)
  }

  res.json({ username: req.user.username })
}
