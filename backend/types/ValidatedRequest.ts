import type { Request } from 'express'
import type { ParamsDictionary, Query } from 'express-serve-static-core'

export type ValidatedRequest<
  TBody,
  TParams = ParamsDictionary,
  TQuery = Query,
> = Request<TParams, unknown, TBody, TQuery>
