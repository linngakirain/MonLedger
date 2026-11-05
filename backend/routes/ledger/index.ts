import {
  EntryParamsSchema,
  GoalPatchSchema,
  GoalPostSchema,
  TransactionPostSchema,
  RateConvertSchema,
  WalletPatchSchema,
  WalletPostSchema,
  AssistantPostSchema,
  AutofillPostSchema,
  CategoryPatchSchema,
  CategoryPostSchema,
  CategoryRulePostSchema,
} from '@monledger/shared/schema/index'
import { Router } from 'express'
import validate from 'express-zod-safe'
import { z } from 'zod'
import { requireBody, requireRoleMinimum } from '#src/middlewares/require/index'
import {
  createTransaction,
  deleteTransaction,
  listTransactions,
  updateTransaction,
} from './transactions.ts'
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategories,
} from './categories.ts'
import { convertRates } from './rates.ts'
import { askAssistant } from './assistant.ts'
import { autofillTransaction } from './autofill.ts'
import { createRule, deleteRule, listRules } from './rules.ts'
import { createGoal, deleteGoal, listGoals, updateGoal } from './goals.ts'
import {
  createWallet,
  deleteWallet,
  listWallets,
  renameWallet,
} from './wallets.ts'

export const router = Router()

router.get('/wallets', requireRoleMinimum('basic'), listWallets)
router.get('/categories', requireRoleMinimum('basic'), listCategories)
router.post(
  '/categories',
  requireRoleMinimum('basic'),
  requireBody(CategoryPostSchema),
  createCategory,
)
router.patch(
  '/categories',
  requireRoleMinimum('basic'),
  requireBody(CategoryPatchSchema),
  updateCategories,
)
router.delete('/categories', requireRoleMinimum('basic'), deleteCategory)
router.get('/rules', requireRoleMinimum('basic'), listRules)
router.post(
  '/rules',
  requireRoleMinimum('basic'),
  requireBody(CategoryRulePostSchema),
  createRule,
)
router.delete('/rules', requireRoleMinimum('basic'), deleteRule)
router.post(
  '/assistant/ask',
  requireRoleMinimum('basic'),
  requireBody(AssistantPostSchema),
  askAssistant,
)
router.post(
  '/rates',
  requireRoleMinimum('basic'),
  requireBody(RateConvertSchema),
  convertRates,
)
router.post(
  '/wallets',
  requireRoleMinimum('basic'),
  requireBody(WalletPostSchema),
  createWallet,
)
router.patch(
  '/wallets',
  requireRoleMinimum('basic'),
  requireBody(WalletPatchSchema),
  renameWallet,
)
router.delete('/wallets', requireRoleMinimum('basic'), deleteWallet)

router.get('/goals', requireRoleMinimum('basic'), listGoals)
router.post(
  '/goals',
  requireRoleMinimum('basic'),
  requireBody(GoalPostSchema),
  createGoal,
)
router.patch(
  '/goals',
  requireRoleMinimum('basic'),
  requireBody(GoalPatchSchema),
  updateGoal,
)
router.delete('/goals', requireRoleMinimum('basic'), deleteGoal)

router.get('/transactions', requireRoleMinimum('basic'), listTransactions)
router.post(
  '/transactions/autofill',
  requireRoleMinimum('basic'),
  requireBody(AutofillPostSchema),
  autofillTransaction,
)
router.post(
  '/transactions',
  requireRoleMinimum('basic'),
  requireBody(TransactionPostSchema),
  createTransaction,
)
router.patch(
  '/transactions/:entryId',
  requireRoleMinimum('basic'),
  validate({ params: EntryParamsSchema, body: TransactionPostSchema }),
  updateTransaction,
)
router.delete(
  '/transactions/:entryId',
  requireRoleMinimum('basic'),
  validate({ params: EntryParamsSchema, body: z.any() }),
  deleteTransaction,
)
