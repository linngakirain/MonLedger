import type { NextConfig } from 'next'

const apiOrigin = process.env.API_URL ?? 'http://127.0.0.1:4000'

const nextConfig: NextConfig = {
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
        source: '/transactions',
        destination: `${apiOrigin}/transactions`,
      },
      {
        source: '/transactions/:entryId',
        destination: `${apiOrigin}/transactions/:entryId`,
      },
      {
        source: '/goals/records',
        destination: `${apiOrigin}/goals`,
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
