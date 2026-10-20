import { config } from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

const envDir = path.dirname(fileURLToPath(import.meta.url))
config({ path: path.resolve(envDir, '../.env') })
config({ path: path.resolve(process.cwd(), '.env') })
config({ path: path.resolve(process.cwd(), '../.env') })
if (process.env.AUTH_SECRET == null && process.env.SESSION_SECRET != null) {
  process.env.AUTH_SECRET = process.env.SESSION_SECRET
}
process.env.AUTH_TRUST_HOST = 'true'

const apiOrigin = process.env.API_URL ?? 'http://127.0.0.1:4000'

const nextConfig: NextConfig = {
  devIndicators: {
    position: 'top-right',
  },
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    return [
      {
        source: '/auth/:path*',
        destination: `${apiOrigin}/auth/:path*`,
      },
      {
        source: '/wallets',
        destination: `${apiOrigin}/wallets`,
      },
      {
        source: '/categories',
        destination: `${apiOrigin}/categories`,
      },
      {
        source: '/rules',
        destination: `${apiOrigin}/rules`,
      },
      {
        source: '/rates',
        destination: `${apiOrigin}/rates`,
      },
      {
        source: '/transactions',
        destination: `${apiOrigin}/transactions`,
      },
      {
        source: '/transactions/autofill',
        destination: `${apiOrigin}/transactions/autofill`,
      },
      {
        source: '/transactions/:entryId',
        destination: `${apiOrigin}/transactions/:entryId`,
      },
      {
        source: '/goals/records',
        destination: `${apiOrigin}/goals`,
      },
      {
        source: '/assistant/ask',
        destination: `${apiOrigin}/assistant/ask`,
      },
    ]
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
}

export default nextConfig
