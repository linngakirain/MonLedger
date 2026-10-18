import { randomBytes } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { envSchema } from '#src/types/env'
import 'dotenv/config'

const envPath = path.join(process.cwd(), '.env')

if (!process.env.SESSION_SECRET) {
  const secret = randomBytes(32).toString('hex')
  const line = `SESSION_SECRET=${secret}\n`
  if (!existsSync(envPath)) {
    writeFileSync(envPath, line)
  } else {
    const current = readFileSync(envPath, 'utf8')
    if (!/^SESSION_SECRET=/m.test(current)) {
      appendFileSync(
        envPath,
        `${current.endsWith('\n') || current.length === 0 ? '' : '\n'}${line}`,
      )
    }
  }
  process.env.SESSION_SECRET = secret
}

const _env = envSchema.safeParse(process.env)

if (!_env.success) {
  console.error(JSON.stringify(_env.error, null, 2))
  process.exit(1)
}

export const env = _env.data
