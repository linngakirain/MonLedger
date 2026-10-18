export function toAmount(amount: string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount)) {
    return null
  }
  const [whole, fraction = ''] = amount.split('.')
  const normalized = `${Number(whole)}.${(fraction + '00').slice(0, 2)}`
  if (Number(normalized) <= 0) {
    return null
  }
  return normalized
}
