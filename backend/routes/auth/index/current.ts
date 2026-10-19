import type { Response } from 'express'
import type { Request } from 'express'
import { reject } from '#src/middlewares/reject'

export async function currentSession(req: Request, res: Response) {
  if (req.user == null) {
    return reject(res)
  }

  const row = await req.app.locals.db.query(
    'SELECT display_currency FROM users WHERE user_id = $1',
    [req.user.userId],
  )
  res.json({
    username: req.user.username,
    displayCurrency: row.rows[0]?.display_currency ?? 'HKD',
  })
}
