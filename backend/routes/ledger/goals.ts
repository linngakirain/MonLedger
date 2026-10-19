import type { Response } from 'express'
import type { Goal, GoalPatch, GoalPost } from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { reject } from '#src/middlewares/reject'
import { isUniqueViolation } from '#src/utils/database/postgresError'
import { toAmount } from '#src/utils/money/toAmount'

function parseGoalQuery(value: unknown) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return null
  }
  const goalId = Number(value)
  if (!Number.isSafeInteger(goalId) || goalId < 1) {
    return null
  }
  return goalId
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null
  }
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(5, 7))
  const day = Number(value.slice(8, 10))
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return value
}

function toGoal(row: {
  goal_id: unknown
  name: string
  target: unknown
  currency: string | null
  completion: string | null
  created_at: string
}): Goal {
  return {
    goalId: Number(row.goal_id),
    name: row.name,
    target: Math.round(Number(row.target) * 100) / 100,
    currency: row.currency ?? '',
    completion: row.completion ?? '',
    createdAt: row.created_at,
  }
}

const goalColumns = `goal_id, name, target, currency,
  to_char(completion, 'YYYY-MM-DD') AS completion,
  to_char(created_at AT TIME ZONE current_setting('TIMEZONE'), 'YYYY-MM-DD') AS created_at`

export async function listGoals(req: ValidatedRequest<unknown>, res: Response) {
  if (req.user == null) {
    return reject(res)
  }

  const rows = await req.app.locals.db.query(
    `SELECT ${goalColumns}
     FROM goals
     WHERE user_id = $1
     ORDER BY goal_id`,
    [req.user.userId],
  )
  res.json(rows.rows.map((row) => toGoal(row)))
}

export async function createGoal(
  req: ValidatedRequest<GoalPost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const target = toAmount(req.body.target)
  const completion = parseDate(req.body.completion)
  if (target == null || completion == null) {
    return res.sendStatus(StatusCode.BadRequest)
  }

  try {
    const inserted = await req.app.locals.db.query(
      `INSERT INTO goals(user_id, name, target, currency, completion)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${goalColumns}`,
      [req.user.userId, req.body.name, target, req.body.currency, completion],
    )
    res.status(StatusCode.OK).json(toGoal(inserted.rows[0]))
  } catch (error) {
    if (isUniqueViolation(error)) {
      return res.sendStatus(StatusCode.Conflict)
    }
    throw error
  }
}

export async function updateGoal(
  req: ValidatedRequest<GoalPatch>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const target = toAmount(req.body.target)
  const completion = parseDate(req.body.completion)
  if (target == null || completion == null) {
    return res.sendStatus(StatusCode.BadRequest)
  }

  try {
    const updated = await req.app.locals.db.query(
      `UPDATE goals
       SET name = $1, target = $2, currency = $3, completion = $4
       WHERE goal_id = $5 AND user_id = $6`,
      [
        req.body.name,
        target,
        req.body.currency,
        completion,
        req.body.goalId,
        req.user.userId,
      ],
    )
    if (updated.rowCount !== 1) {
      return res.sendStatus(StatusCode.NotFound)
    }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return res.sendStatus(StatusCode.Conflict)
    }
    throw error
  }

  res.sendStatus(StatusCode.OK)
}

export async function deleteGoal(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const goalId = parseGoalQuery(req.query.goalId)
  if (goalId == null) {
    return res.sendStatus(StatusCode.BadRequest)
  }

  const deleted = await req.app.locals.db.query(
    'DELETE FROM goals WHERE goal_id = $1 AND user_id = $2',
    [goalId, req.user.userId],
  )
  if (deleted.rowCount !== 1) {
    return res.sendStatus(StatusCode.NotFound)
  }
  res.sendStatus(StatusCode.OK)
}
