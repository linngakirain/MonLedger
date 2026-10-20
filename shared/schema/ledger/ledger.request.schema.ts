import { z } from 'zod'
import { DirectionSchema } from './ledger.schema.ts'

const CurrencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/)

export const WalletPostSchema = z.object({
  name: z.string().trim().min(1).max(40),
  currency: CurrencySchema,
})

export const WalletPatchSchema = WalletPostSchema.extend({
  walletId: z.coerce.number().int().positive(),
})

export const DisplayCurrencySchema = z.object({
  currency: CurrencySchema,
})

export const RateConvertSchema = z.object({
  items: z
    .array(
      z.object({
        amount: z.number().finite(),
        from: CurrencySchema,
        to: CurrencySchema,
      }),
    )
    .max(5000),
})

export const GoalPostSchema = z.object({
  name: z.string().trim().min(1).max(40),
  target: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  completion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export const GoalPatchSchema = GoalPostSchema.extend({
  goalId: z.coerce.number().int().positive(),
})

export const AssistantPostSchema = z.object({
  question: z.string().trim().min(1).max(200),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export const AutofillPostSchema = z.object({
  image: z.string().min(32).max(2_000_000),
  now: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
})

export const AutofillResultSchema = z.object({
  amount: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/),
  direction: DirectionSchema,
  category: z.string().trim().min(1).max(40),
  ts: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  remark: z.string().trim().max(80),
  walletId: z.number().int().positive().nullable(),
})

export const CategoryRulePostSchema = z.object({
  keyword: z.string().trim().min(1).max(40),
  category: z.string().trim().min(1).max(40),
})

export const EntryParamsSchema = z.object({
  entryId: z.string().regex(/^\d+$/),
})

export const TransactionPostSchema = z.object({
  walletId: z.coerce.number().int().positive(),
  amount: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/),
  direction: DirectionSchema,
  category: z.string().trim().min(1).max(40),
  ts: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  remark: z.string().trim().max(80),
})

export type DisplayCurrency = z.infer<typeof DisplayCurrencySchema>
export type RateConvert = z.infer<typeof RateConvertSchema>
export type WalletPost = z.infer<typeof WalletPostSchema>
export type WalletPatch = z.infer<typeof WalletPatchSchema>
export type GoalPost = z.infer<typeof GoalPostSchema>
export type GoalPatch = z.infer<typeof GoalPatchSchema>
export type TransactionPost = z.infer<typeof TransactionPostSchema>
export type CategoryRulePost = z.infer<typeof CategoryRulePostSchema>
export type AssistantPost = z.infer<typeof AssistantPostSchema>
export type AutofillPost = z.infer<typeof AutofillPostSchema>
export type AutofillResult = z.infer<typeof AutofillResultSchema>
