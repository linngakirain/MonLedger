import { SignJWT, jwtVerify } from 'jose'
import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'

if (process.env.AUTH_SECRET == null || process.env.AUTH_SECRET.length === 0) {
  throw new Error('AUTH_SECRET is not set')
}

const sessionWindow = Number(process.env.SESSION_WINDOW ?? 86_400)

function key(secret: string | string[]) {
  const value = Array.isArray(secret) ? secret[0] : secret
  return new TextEncoder().encode(value)
}

export const { handlers, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: 'jwt', maxAge: sessionWindow },
  cookies: {
    sessionToken: {
      name: '__Host-session',
      options: {
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
        secure: true,
      },
    },
  },
  jwt: {
    async encode({ token, secret, maxAge }) {
      if (token?.sub == null) {
        return ''
      }
      return new SignJWT({ name: token.name })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(token.sub)
        .setIssuedAt()
        .setExpirationTime(`${maxAge ?? sessionWindow}s`)
        .sign(key(secret))
    },
    async decode({ token, secret }) {
      if (token == null || token.length === 0) {
        return null
      }
      try {
        const { payload } = await jwtVerify(token, key(secret))
        return {
          sub: payload.sub,
          name: typeof payload.name === 'string' ? payload.name : undefined,
        }
      } catch {
        return null
      }
    },
  },
  providers: [
    Credentials({
      credentials: {
        username: {},
        password: {},
      },
      async authorize(credentials) {
        const username = credentials.username
        const password = credentials.password
        if (typeof username !== 'string' || typeof password !== 'string') {
          return null
        }
        const response = await fetch(
          `${process.env.API_URL ?? 'http://127.0.0.1:3000'}/auth/login`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password }),
          },
        )
        if (!response.ok) {
          return null
        }
        const body = (await response.json()) as {
          userId: number
          username: string
        }
        return { id: String(body.userId), name: body.username }
      },
    }),
  ],
})
