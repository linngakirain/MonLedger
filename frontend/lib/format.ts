import type { Transaction } from '@monledger/shared/schema/index'
import { roundMoney } from '@monledger/shared/ledger/money'

export function formatMoney(amount: number) {
  const value = roundMoney(amount)
  const sign = value < 0 ? '−' : ''
  return `${sign}${Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatDollar(amount: number) {
  const value = roundMoney(amount)
  const sign = value < 0 ? '−' : ''
  return `${sign}$${Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatTime(ts: string) {
  if (!/^\d{12}$/.test(ts)) {
    return ts
  }
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} ${ts.slice(8, 10)}:${ts.slice(10, 12)}`
}

export function transactionAmount(transaction: Transaction) {
  return transaction.debit > 0 ? transaction.debit : -transaction.credit
}
