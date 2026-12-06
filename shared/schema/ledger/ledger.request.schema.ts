import { z } from 'zod'
import { CategoryKindSchema, DirectionSchema } from './ledger.schema.ts'
import { isSupportedCurrency } from '../../ledger/currencies.ts'

const CurrencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/)

const SupportedCurrencySchema = CurrencySchema.refine(isSupportedCurrency, {
  message: 'Unsupported currency',
})

export const WalletPostSchema = z.object({
  name: z.string().trim().min(1).max(40),
  currency: SupportedCurrencySchema,
})

export const WalletPatchSchema = z.object({
  walletId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(40),
  // Allow keeping a legacy code already on the wallet; new codes must be listed.
  currency: CurrencySchema,
})

export const DisplayCurrencySchema = z.object({
  currency: SupportedCurrencySchema,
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
  currency: SupportedCurrencySchema,
  completion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export const GoalPatchSchema = z.object({
  goalId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(40),
  target: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/),
  currency: CurrencySchema,
  completion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export const AssistantChatTurnSchema = z.object({
  question: z.string().trim().min(1).max(200),
  reply: z.string().trim().min(1).max(4000),
})

export const AssistantPostSchema = z.object({
  question: z.string().trim().min(1).max(200),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mode: z.enum(['numbers', 'advice']).default('numbers'),
  goal: z.string().trim().min(1).max(40).optional(),
  chatHistory: z.array(AssistantChatTurnSchema).max(10).optional(),
})

const MoneyPairSchema = z.object({
  moneyIn: z.number(),
  moneyOut: z.number(),
  currency: z.string(),
  monthLabel: z.string().optional(),
})

const CategoryRowSchema = z.object({
  name: z.string(),
  amount: z.number(),
})

const GoalProgressSchema = z.object({
  name: z.string(),
  currency: z.string(),
  target: z.number(),
  saved: z.number(),
  reached: z.boolean(),
  deadlinePassed: z.boolean(),
  likelihoodPercent: z.number(),
  requiredMonthly: z.number().nullable(),
  projected: z.number().optional(),
  daysLeft: z.number().optional(),
  need: z.number().optional(),
})

const AdviceTrialRowSchema = z.object({
  cat: z.string(),
  net: z.number(),
})

const AdviceMonthSummarySchema = z.object({
  id: z.string(),
  items: z.array(
    z.object({
      cat: z.string(),
      net: z.number(),
    }),
  ),
})

export const AssistantPresentationSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('month_summary'),
    ...MoneyPairSchema.shape,
  }),
  z.object({
    kind: z.literal('category_total'),
    category: z.string(),
    amount: z.number(),
    currency: z.string(),
    monthLabel: z.string(),
  }),
  z.object({
    kind: z.literal('top_categories'),
    currency: z.string(),
    monthLabel: z.string(),
    rows: z.array(CategoryRowSchema),
  }),
  z.object({
    kind: z.literal('spend_vs_prior'),
    currency: z.string(),
    currentLabel: z.string(),
    priorLabel: z.string(),
    currentOut: z.number(),
    priorOut: z.number(),
    delta: z.number(),
  }),
  z.object({
    kind: z.literal('goal_status'),
    goal: GoalProgressSchema,
  }),
  z.object({
    kind: z.literal('wallet_balances'),
    displayCurrency: z.string(),
    wallets: z.array(
      z.object({
        name: z.string(),
        balance: z.number(),
        currency: z.string(),
        displayBalance: z.number().nullable(),
      }),
    ),
  }),
  z.object({
    kind: z.literal('advice'),
    monthLabel: z.string(),
    displayCurrency: z.string(),
    total: z.number().optional(),
    moneyIn: z.number().optional(),
    moneyOut: z.number().optional(),
    trialBalance: z.array(AdviceTrialRowSchema).optional(),
    months: z.array(AdviceMonthSummarySchema).optional(),
    spendVsPrior: z
      .object({
        priorLabel: z.string(),
        currentOut: z.number(),
        priorOut: z.number(),
        delta: z.number(),
      })
      .optional(),
    goal: GoalProgressSchema.nullable().optional(),
    need: z.number().nullable().optional(),
  }),
])

export const AssistantReplySchema = z.object({
  reply: z.string(),
  presentation: AssistantPresentationSchema.optional(),
})

export const AutofillPostSchema = z.object({
  image: z.string().min(32).max(2_000_000),
  now: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
})

export const AutofillResultSchema = z.object({
  text: z.string(),
  configured: z.boolean(),
  amount: z
    .string()
    .regex(/^\d{1,8}(\.\d{1,2})?$/)
    .nullable(),
  direction: DirectionSchema.nullable(),
  category: z.string().trim().min(1).max(40).nullable(),
  ts: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    .nullable(),
  remark: z.string().trim().max(80).nullable(),
  walletId: z.number().int().positive().nullable(),
  message: z.string().optional(),
})

export const CategoryRulePostSchema = z.object({
  keyword: z.string().trim().min(1).max(40),
  category: z.string().trim().min(1).max(40),
})

export const CategoryPostSchema = z.object({
  name: z.string().trim().min(1).max(40),
  kind: CategoryKindSchema,
})

export const CategoryPatchSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        kind: CategoryKindSchema,
      }),
    )
    .min(1)
    .max(200),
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
export type CategoryPost = z.infer<typeof CategoryPostSchema>
export type CategoryPatch = z.infer<typeof CategoryPatchSchema>
export type AssistantPost = z.infer<typeof AssistantPostSchema>
export type AssistantPresentation = z.infer<typeof AssistantPresentationSchema>
export type AssistantReply = z.infer<typeof AssistantReplySchema>
export type AutofillPost = z.infer<typeof AutofillPostSchema>
export type AutofillResult = z.infer<typeof AutofillResultSchema>
