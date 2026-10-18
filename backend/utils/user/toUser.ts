import type { User, UserAuth } from '@monledger/shared/schema/index'

export function toUser(info: any): User | undefined {
  if (info == null) {
    return undefined
  }

  return {
    userId: info['user_id'],
    username: info['username'],
    role: info['role'],
  }
}

export function toUserAuth(info: any): UserAuth | undefined {
  if (info == null) {
    return undefined
  }

  return {
    userId: info['user_id'],
    username: info['username'],
    passwordHash: info['password_hash'],
    role: info['role'],
  }
}
