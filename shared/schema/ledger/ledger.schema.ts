import { z } from 'zod'

export const DirectionSchema = z.enum(['in', 'out'])

export const CategoryKindSchema = z.enum(['income', 'expense'])

export const CategorySchema = z.object({
  name: z.string(),
  kind: CategoryKindSchema,
})

export const WalletSchema = z.object({
  walletId: z.number().int().positive(),
  name: z.string(),
  balance: z.number(),
  currency: z.string(),
  displayBalance: z.number().nullable(),
})

export const GoalSchema = z.object({
  goalId: z.number().int().positive(),
  name: z.string(),
  target: z.number(),
  currency: z.string(),
  completion: z.string(),
  createdAt: z.string(),
})

export const TransactionSchema = z.object({
  transactionId: z.number().int().positive(),
  entryId: z.number().int().positive(),
  walletId: z.number().int().positive(),
  ts: z.string(),
  account: z.string(),
  debit: z.number(),
  credit: z.number(),
  category: z.string(),
  remark: z.string(),
})

export const CategoryRuleSchema = z.object({
  ruleId: z.number().int().positive(),
  keyword: z.string(),
  category: z.string(),
})

export type Direction = z.infer<typeof DirectionSchema>
export type CategoryKind = z.infer<typeof CategoryKindSchema>
export type Category = z.infer<typeof CategorySchema>
export type CategoryRule = z.infer<typeof CategoryRuleSchema>
export type Wallet = z.infer<typeof WalletSchema>
export type Goal = z.infer<typeof GoalSchema>
export type Transaction = z.infer<typeof TransactionSchema>
