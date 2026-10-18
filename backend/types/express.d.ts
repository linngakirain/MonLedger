import type { User } from '@monledger/shared/schema/index'
import type { Pool } from 'pg'
import type { Env } from './env.ts'

declare global {
  namespace Express {
    interface Locals {
      db: Pool
      SESSION_WINDOW: Env['SESSION_WINDOW']
    }

    interface Request {
      user?: User
    }
  }
}
