import { z } from 'zod'
import { UserSchema } from './user.schema.ts'

const UserPasswordSchema = z.string().min(8).max(256)

export const UserAuthRequestSchema = UserSchema.pick({
  username: true,
}).safeExtend({ password: UserPasswordSchema })

export const GenaiModelSchema = z.enum([
  'DeepSeek-V3.2',
  'DeepSeek-V4-Flash',
  'DeepSeek-V4-Pro',
])

export const AiSettingsPutSchema = z.object({
  model: GenaiModelSchema,
  /** Omit to keep existing key; null or "" clears the key. */
  apiKey: z.string().max(512).nullable().optional(),
})

export const AiSettingsGetSchema = z.object({
  configured: z.boolean(),
  model: GenaiModelSchema,
  keyPreview: z.string().nullable(),
})

export type UserPostAuthRequest = z.infer<typeof UserAuthRequestSchema>
export type AiSettingsPut = z.infer<typeof AiSettingsPutSchema>
export type AiSettingsGet = z.infer<typeof AiSettingsGetSchema>
export type GenaiModel = z.infer<typeof GenaiModelSchema>
