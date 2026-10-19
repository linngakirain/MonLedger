import { jwtVerify } from 'jose'
import { env } from '#src/env'

function key() {
  return new TextEncoder().encode(env.SESSION_SECRET)
}

export async function readSessionToken(token: string) {
  const { payload } = await jwtVerify(token, key())
  const userId = Number(payload.sub)
  if (!Number.isSafeInteger(userId) || userId < 1) {
    return null
  }
  return userId
}
