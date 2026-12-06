import {
  AiSettingsPutSchema,
  DisplayCurrencySchema,
  UserAuthRequestSchema,
} from '@monledger/shared/schema/index'
import { Router } from 'express'
import { getAiSettings, putAiSettings } from './aiSettings.ts'
import { updateDisplayCurrency } from './currency.ts'
import { currentSession } from './current.ts'
import { login } from './login.ts'
import { signup } from './signup.ts'
import { requireBody, requireRoleMinimum } from '#src/middlewares/require/index'

export const router = Router()

router.post('/signup', requireBody(UserAuthRequestSchema), signup)

router.post('/login', requireBody(UserAuthRequestSchema), login)

router.get('/session', requireRoleMinimum('basic'), currentSession)
router.patch(
  '/currency',
  requireRoleMinimum('basic'),
  requireBody(DisplayCurrencySchema),
  updateDisplayCurrency,
)
router.get('/ai-settings', requireRoleMinimum('basic'), getAiSettings)
router.put(
  '/ai-settings',
  requireRoleMinimum('basic'),
  requireBody(AiSettingsPutSchema),
  putAiSettings,
)
