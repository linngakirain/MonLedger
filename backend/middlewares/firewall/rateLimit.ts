import rateLimiter, { ipKeyGenerator } from 'express-rate-limit'

const ONE_MINUTE = 1000 * 60

export function rateLimit(authenticatedLimit: number, publicLimit: number) {
  return rateLimiter({
    windowMs: ONE_MINUTE,
    limit: (req) => {
      return req.user == null ? publicLimit : authenticatedLimit
    },
    keyGenerator: (req) =>
      req.user?.userId.toString() ?? ipKeyGenerator(req.ip!),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: null,
  })
}
