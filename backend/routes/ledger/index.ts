import {
  TransactionPostSchema,
  WalletPostSchema,
} from '@monledger/shared/schema/index'
import { Router } from 'express'
import { requireBody, requireRoleMinimum } from '#src/middlewares/require/index'
import { createTransaction, listTransactions } from './transactions.ts'
import { createWallet, listWallets } from './wallets.ts'

export const router = Router()

router.get('/wallets', requireRoleMinimum('basic'), listWallets)
router.post(
  '/wallets',
  requireRoleMinimum('basic'),
  requireBody(WalletPostSchema),
  createWallet,
)

router.get('/transactions', requireRoleMinimum('basic'), listTransactions)
router.post(
  '/transactions',
  requireRoleMinimum('basic'),
  requireBody(TransactionPostSchema),
  createTransaction,
)
