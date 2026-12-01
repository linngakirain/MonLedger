import type { Response } from 'express'
import type {
  CategoryRule,
  CategoryRulePost,
} from '@monledger/shared/schema/index'
import { StatusCode } from '@monledger/shared/types/statusCode'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { isUniqueViolation } from '#src/utils/database/postgresError'
import { categoryExists } from './categories.ts'

export async function listRules(req: ValidatedRequest<unknown>, res: Response) {
  if (req.user == null) {
    return reject(res)
  }
  const rows = await req.app.locals.db.query(
    `SELECT rule_id, keyword, category
     FROM category_rules
     WHERE user_id = $1
     ORDER BY lower(keyword)`,
    [req.user.userId],
  )
  const rules: CategoryRule[] = rows.rows.map((row) => ({
    ruleId: Number(row.rule_id),
    keyword: String(row.keyword),
    category: String(row.category),
  }))
  res.json(rules)
}

export async function createRule(
  req: ValidatedRequest<CategoryRulePost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  if (
    !(await categoryExists(
      req.app.locals.db,
      req.user.userId,
      req.body.category,
    ))
  ) {
    return res
      .status(StatusCode.BadRequest)
      .json({ message: 'Choose a category from Settings first.' })
  }
  try {
    await req.app.locals.db.query(
      `INSERT INTO category_rules(user_id, keyword, category)
       VALUES ($1, $2, $3)`,
      [req.user.userId, req.body.keyword, req.body.category],
    )
  } catch (error) {
    if (isUniqueViolation(error)) {
      return res
        .status(StatusCode.Conflict)
        .json({ message: 'That keyword is already used.' })
    }
    throw error
  }
  res.sendStatus(StatusCode.OK)
}

export async function deleteRule(
  req: ValidatedRequest<unknown>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  const value = req.query.ruleId
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return res.sendStatus(StatusCode.BadRequest)
  }
  const ruleId = Number(value)
  if (!Number.isSafeInteger(ruleId) || ruleId < 1) {
    return res.sendStatus(StatusCode.BadRequest)
  }
  const deleted = await req.app.locals.db.query(
    'DELETE FROM category_rules WHERE rule_id = $1 AND user_id = $2',
    [ruleId, req.user.userId],
  )
  if (deleted.rowCount !== 1) {
    return res.sendStatus(StatusCode.NotFound)
  }
  res.sendStatus(StatusCode.OK)
}
