import z from 'zod'

const ONE_DAY = 86400

export const envSchema = z.object({
  PORT: z.coerce.number().min(1).max(65535).default(4000),
  DATABASE_URL: z.string(),
  SESSION_WINDOW: z.coerce.number().min(0).max(ONE_DAY).default(ONE_DAY),
  SESSION_SECRET: z.string().min(1),

  RATELIMIT_AUTHENTICATED_LIMIT: z.coerce.number().min(0).default(300),
  RATELIMIT_PUBLIC_LIMIT: z.coerce.number().min(0).default(30),

  IP_ALLOWLIST: z.string().default('127.0.0.1 ::1 ::ffff:127.0.0.1'),

  APP_KEY_PATH: z.string().optional(),
  APP_CERT_PATH: z.string().optional(),

  FX_URL: z.url().default('https://api.frankfurter.dev/v1/latest'),
  GENAI_URL: z
    .url()
    .default(
      'https://api.hku.hk/claude/student/model/claude-haiku-4.5/converse',
    ),
  GENAI_SUBSCRIPTION_KEY: z.string().min(1).optional(),
})

export type Env = z.infer<typeof envSchema>
