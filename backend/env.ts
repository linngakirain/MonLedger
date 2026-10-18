import { envSchema } from '#src/types/env'
import 'dotenv/config'

const _env = envSchema.safeParse(process.env)

if (!_env.success) {
  console.error(JSON.stringify(_env.error, null, 2))
  process.exit(1)
}

export const env = _env.data
