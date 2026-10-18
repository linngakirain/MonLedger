import { z } from 'zod'

export const RoleSchema = z.enum(['premium', 'basic']).default('basic')

export const UserSchema = z.object({
  userId: z.coerce.number(),
  username: z.string().min(1).max(16),
  role: RoleSchema,
})

export const UserAuthSchema = UserSchema.extend({
  passwordHash: z.string(),
})

export type User = z.infer<typeof UserSchema>
export type UserAuth = z.infer<typeof UserAuthSchema>
export type UserRole = z.infer<typeof RoleSchema>
