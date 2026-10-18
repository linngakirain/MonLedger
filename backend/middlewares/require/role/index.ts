import type { UserRole } from '@monledger/shared/schema/index'
import { requireRole } from './requireRole.ts'

const map = {
  premium: requireRole(['premium']),
  basic: requireRole(['premium', 'basic']),
}

export const requireRoleMinimum = (role: UserRole) => map[role]
