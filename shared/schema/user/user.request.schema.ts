import { z } from 'zod'
import { UserSchema } from './user.schema.ts'

const UserPasswordSchema = z.string().min(8).max(256)

export const UserAuthRequestSchema = UserSchema.pick({
  username: true,
}).safeExtend({ password: UserPasswordSchema })

export type UserPostAuthRequest = z.infer<typeof UserAuthRequestSchema>
