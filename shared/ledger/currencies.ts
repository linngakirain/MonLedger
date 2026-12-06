/** Currencies offered in UI Selects; Frankfurter FX supports these codes. */
export const SUPPORTED_CURRENCIES = [
  'HKD',
  'USD',
  'CNY',
  'EUR',
  'GBP',
  'JPY',
  'SGD',
  'AUD',
  'CAD',
  'CHF',
] as const

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number]

export const DEFAULT_CURRENCY: SupportedCurrency = 'HKD'

export function isSupportedCurrency(value: string): value is SupportedCurrency {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(value)
}

/** Menu codes, keeping an orphan/legacy value visible when editing. */
export function currencySelectOptions(current?: string): string[] {
  const codes: string[] = [...SUPPORTED_CURRENCIES]
  const orphan = current?.trim().toUpperCase() ?? ''
  if (orphan.length === 3 && !codes.includes(orphan)) {
    codes.unshift(orphan)
  }
  return codes
}
