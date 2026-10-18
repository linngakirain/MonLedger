import { Router } from 'express'
import { router as AuthIndexRouter } from './index/index.ts'

export const router = Router()
router.use(AuthIndexRouter)
