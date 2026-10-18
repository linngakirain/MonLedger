import z from 'zod'

const ONE_DAY = 86400

export const envSchema = z.object({
  PORT: z.coerce.number().min(1).max(65535).default(3000),
  DATABASE_URL: z.string(),
  SESSION_WINDOW: z.coerce.number().min(0).max(ONE_DAY),
  SESSION_SECRET: z.string(),

  RATELIMIT_AUTHENTICATED_LIMIT: z.coerce.number().min(0),
  RATELIMIT_PUBLIC_LIMIT: z.coerce.number().min(0),

  IP_ALLOWLIST: z.string(),

  APP_KEY_PATH: z.string(),
  APP_CERT_PATH: z.string(),
})

export type Env = z.infer<typeof envSchema>
