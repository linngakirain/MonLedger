import { z } from 'zod'
import { DirectionSchema } from './ledger.schema.ts'

export const WalletPostSchema = z.object({
  name: z.string().trim().min(1).max(40),
})

export const WalletPatchSchema = WalletPostSchema.extend({
  walletId: z.coerce.number().int().positive(),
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

export type WalletPost = z.infer<typeof WalletPostSchema>
export type WalletPatch = z.infer<typeof WalletPatchSchema>
export type TransactionPost = z.infer<typeof TransactionPostSchema>
