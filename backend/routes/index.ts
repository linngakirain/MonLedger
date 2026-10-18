import { Router } from 'express'
import { router as authRouter } from './auth/index.ts'
import { router as ledgerRouter } from './ledger/index.ts'

export const router = Router()

router.use('/auth', authRouter)
router.use(ledgerRouter)
