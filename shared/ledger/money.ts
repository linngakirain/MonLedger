/** Integer cents avoid IEEE float drift on ledger amounts. */

export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) {
    return 0
  }
  return Math.round(amount * 100)
}

export function fromCents(cents: number): number {
  return cents / 100
}

export function roundMoney(amount: number): number {
  return fromCents(toCents(amount))
}

export function sumMoney(amounts: Iterable<number>): number {
  let cents = 0
  for (const amount of amounts) {
    cents += toCents(amount)
  }
  return fromCents(cents)
}

export function subMoney(left: number, right: number): number {
  return fromCents(toCents(left) - toCents(right))
}
