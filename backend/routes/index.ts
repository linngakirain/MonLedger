import { Router } from 'express'
import { router as authRouter } from './auth/index.ts'

export const router = Router()

router.use('/auth', authRouter)
