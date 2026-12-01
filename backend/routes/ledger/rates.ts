import type { Response } from 'express'
import type { RateConvert } from '@monledger/shared/schema/index'
import { fromCents } from '../../../shared/ledger/money.ts'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { env } from '#src/env'

const hour = 60 * 60 * 1000
const cached = new Map<string, { at: number; perUnit: number }>()

export async function unitRate(from: string, to: string) {
  if (from === '' || to === '') {
    return null
  }
  if (from === to) {
    return 1
  }

  const key = `${from}:${to}`
  const hit = cached.get(key)
  if (hit != null && Date.now() - hit.at < hour) {
    return hit.perUnit
  }

  try {
    const response = await fetch(
      `${env.FX_URL}?amount=1&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      { signal: AbortSignal.timeout(5000) },
    )
    if (!response.ok) {
      return hit?.perUnit ?? null
    }
    const body = (await response.json()) as { rates?: Record<string, number> }
    const perUnit = body.rates?.[to]
    if (
      typeof perUnit !== 'number' ||
      !Number.isFinite(perUnit) ||
      perUnit <= 0
    ) {
      return hit?.perUnit ?? null
    }
    cached.set(key, { at: Date.now(), perUnit })
    return perUnit
  } catch {
    return hit?.perUnit ?? null
  }
}

export async function convertAmount(amount: number, from: string, to: string) {
  if (!Number.isFinite(amount)) {
    return null
  }
  if (amount === 0) {
    return 0
  }
  const rate = await unitRate(from, to)
  if (rate == null) {
    return null
  }
  return fromCents(Math.round(amount * rate * 100))
}

export async function convertRates(
  req: ValidatedRequest<RateConvert>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }

  const amounts: (number | null)[] = []
  for (const item of req.body.items) {
    amounts.push(await convertAmount(item.amount, item.from, item.to))
  }
  res.json({ amounts })
}
