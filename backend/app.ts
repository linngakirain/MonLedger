import pg from 'pg'
import express from 'express'
import 'dotenv/config'
import { globalErrorHandler } from './middlewares/globalErrorHandler.ts'
import { env } from './env.ts'
import { notFoundHandler } from './middlewares/notFoundHandler.ts'
import { requireRoleMinimum } from './middlewares/require/role/index.ts'
import { router } from './routes/index.ts'
import fs from 'fs'
import https from 'https'
import cookieParser from 'cookie-parser'
import { allowList, rateLimit } from './middlewares/firewall/index.ts'
import { injectUser } from './middlewares/injectUser.ts'

const app = express()

app.use((req, res, next) => {
  const parser =
    req.path === '/transactions/autofill'
      ? express.json({ limit: '3mb' })
      : express.json()
  return parser(req, res, next)
})
app.use(cookieParser(env.SESSION_SECRET))

app.use(injectUser)
app.use(allowList(env.IP_ALLOWLIST.split(' ')))
app.use(
  rateLimit(env.RATELIMIT_AUTHENTICATED_LIMIT, env.RATELIMIT_PUBLIC_LIMIT),
)

const db = new pg.Pool({ connectionString: env.DATABASE_URL })
app.locals.db = db
app.locals.SESSION_WINDOW = env.SESSION_WINDOW

app.use(router)

app.use(requireRoleMinimum('basic'))
app.use(notFoundHandler)
app.use(globalErrorHandler)

if (env.APP_KEY_PATH && env.APP_CERT_PATH) {
  const options = {
    key: fs.readFileSync(env.APP_KEY_PATH),
    cert: fs.readFileSync(env.APP_CERT_PATH),
  }

  https.createServer(options, app).listen(env.PORT, () => {
    console.log(`Running HTTPS on ${env.PORT}`)
  })
} else {
  app.listen(env.PORT, () => {
    console.log(`Running HTTP on ${env.PORT}`)
  })
}

export default app
