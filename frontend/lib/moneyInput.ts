/** Keep typed money to at most 8 integer digits and 2 decimal places. */
export function sanitizeMoneyInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, '')
  if (cleaned === '') {
    return ''
  }

  const firstDot = cleaned.indexOf('.')
  if (firstDot === -1) {
    return cleaned.slice(0, 8)
  }

  const intPart = cleaned.slice(0, firstDot).replace(/\./g, '').slice(0, 8)
  const fracPart = cleaned
    .slice(firstDot + 1)
    .replace(/\./g, '')
    .slice(0, 2)
  return `${intPart}.${fracPart}`
}

export function isMoneyAmount(value: string, { allowZero = false } = {}) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) {
    return false
  }
  const amount = Number(value)
  return allowZero ? amount >= 0 : amount > 0
}
