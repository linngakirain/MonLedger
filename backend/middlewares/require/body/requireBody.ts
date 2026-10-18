import validate from 'express-zod-safe'
import type { ZodType } from 'zod'

export const requireBody = (body: ZodType) => validate({ body })
