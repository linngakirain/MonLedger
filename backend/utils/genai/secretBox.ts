import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto'
import { env } from '#src/env'

function keyBytes() {
  return createHash('sha256').update(env.SESSION_SECRET).digest()
}

export function encryptSecret(plain: string) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyBytes(), nonce)
  const encrypted = Buffer.concat([
    cipher.update(plain, 'utf8'),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return {
    ciphertext: Buffer.concat([encrypted, tag]).toString('base64'),
    nonce: nonce.toString('base64'),
  }
}

export function decryptSecret(ciphertext: string, nonce: string) {
  const raw = Buffer.from(ciphertext, 'base64')
  if (raw.length < 17) {
    throw new Error('ciphertext')
  }
  const data = raw.subarray(0, raw.length - 16)
  const tag = raw.subarray(raw.length - 16)
  const decipher = createDecipheriv(
    'aes-256-gcm',
    keyBytes(),
    Buffer.from(nonce, 'base64'),
  )
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString(
    'utf8',
  )
}

export function keyPreview(plain: string) {
  if (plain.length <= 4) {
    return '••••'
  }
  return `••••${plain.slice(-4)}`
}
