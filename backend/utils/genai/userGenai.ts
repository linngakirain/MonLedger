import type { Pool } from 'pg'
import { GENAI_MODELS, type GenaiModel } from './chatCompletions.ts'
import { decryptSecret, encryptSecret, keyPreview } from './secretBox.ts'

export type UserGenaiSettings = {
  configured: boolean
  model: GenaiModel
  keyPreview: string | null
}

export type UserGenaiCredentials = {
  apiKey: string
  model: GenaiModel
} | null

function asModel(value: unknown): GenaiModel {
  if (
    typeof value === 'string' &&
    (GENAI_MODELS as readonly string[]).includes(value)
  ) {
    return value as GenaiModel
  }
  return 'DeepSeek-V4-Flash'
}

export async function getUserGenaiSettings(
  db: Pool,
  userId: number,
): Promise<UserGenaiSettings> {
  const result = await db.query(
    `SELECT genai_key_ciphertext, genai_key_nonce, genai_model
     FROM users WHERE user_id = $1`,
    [userId],
  )
  const row = result.rows[0]
  const model = asModel(row?.genai_model)
  const ciphertext = row?.genai_key_ciphertext as string | null | undefined
  const nonce = row?.genai_key_nonce as string | null | undefined
  if (
    ciphertext == null ||
    ciphertext.length === 0 ||
    nonce == null ||
    nonce.length === 0
  ) {
    return { configured: false, model, keyPreview: null }
  }
  try {
    const plain = decryptSecret(ciphertext, nonce)
    return {
      configured: true,
      model,
      keyPreview: keyPreview(plain),
    }
  } catch {
    return { configured: false, model, keyPreview: null }
  }
}

export async function getUserGenaiCredentials(
  db: Pool,
  userId: number,
): Promise<UserGenaiCredentials> {
  const result = await db.query(
    `SELECT genai_key_ciphertext, genai_key_nonce, genai_model
     FROM users WHERE user_id = $1`,
    [userId],
  )
  const row = result.rows[0]
  const model = asModel(row?.genai_model)
  const ciphertext = row?.genai_key_ciphertext as string | null | undefined
  const nonce = row?.genai_key_nonce as string | null | undefined
  if (
    ciphertext == null ||
    ciphertext.length === 0 ||
    nonce == null ||
    nonce.length === 0
  ) {
    return null
  }
  try {
    return { apiKey: decryptSecret(ciphertext, nonce), model }
  } catch {
    return null
  }
}

export async function saveUserGenaiSettings(
  db: Pool,
  userId: number,
  input: { model: GenaiModel; apiKey?: string | null },
) {
  if (input.apiKey === null || input.apiKey === '') {
    await db.query(
      `UPDATE users
       SET genai_key_ciphertext = NULL,
           genai_key_nonce = NULL,
           genai_model = $2
       WHERE user_id = $1`,
      [userId, input.model],
    )
    return
  }
  if (input.apiKey != null) {
    const boxed = encryptSecret(input.apiKey.trim())
    await db.query(
      `UPDATE users
       SET genai_key_ciphertext = $2,
           genai_key_nonce = $3,
           genai_model = $4
       WHERE user_id = $1`,
      [userId, boxed.ciphertext, boxed.nonce, input.model],
    )
    return
  }
  await db.query(`UPDATE users SET genai_model = $2 WHERE user_id = $1`, [
    userId,
    input.model,
  ])
}
