import { UserAuthRequestSchema } from '@monledger/shared/schema/index'
import { Router } from 'express'
import { currentSession } from './current.ts'
import { login } from './login.ts'
import { logout } from './logout.ts'
import { signup } from './signup.ts'
import { requireBody, requireRoleMinimum } from '#src/middlewares/require/index'

export const router = Router()

router.post('/signup', requireBody(UserAuthRequestSchema), signup)

router.post('/login', requireBody(UserAuthRequestSchema), login)

router.get('/session', requireRoleMinimum('basic'), currentSession)

router.post('/logout', requireRoleMinimum('basic'), logout)
