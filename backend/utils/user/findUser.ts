import type { Pool } from 'pg'
import { toUser, toUserAuth } from './toUser.ts'
import type { User, UserAuth } from '@monledger/shared/schema/index'

export async function findUserByUserId(
  db: Pool,
  userId: number,
): Promise<User | undefined> {
  const result = await db.query(
    'SELECT user_id, username, role FROM users WHERE user_id = $1',
    [userId],
  )
  return toUser(result.rows[0])
}

export async function findUserAuthByUsername(
  db: Pool,
  username: string,
): Promise<UserAuth | undefined> {
  const result = await db.query(
    'SELECT user_id, username, password_hash, role FROM users WHERE username = $1',
    [username],
  )
  return toUserAuth(result.rows[0])
}
