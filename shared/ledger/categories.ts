export type CategoryKind = 'income' | 'expense'

export type DefaultCategory = {
  name: string
  kind: CategoryKind
}

export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  { name: 'Food', kind: 'expense' },
  { name: 'Groceries', kind: 'expense' },
  { name: 'Transport', kind: 'expense' },
  { name: 'Housing', kind: 'expense' },
  { name: 'Utilities', kind: 'expense' },
  { name: 'Shopping', kind: 'expense' },
  { name: 'Entertainment', kind: 'expense' },
  { name: 'Health', kind: 'expense' },
  { name: 'Education', kind: 'expense' },
  { name: 'Subscriptions', kind: 'expense' },
  { name: 'Personal', kind: 'expense' },
  { name: 'Travel', kind: 'expense' },
  { name: 'Other', kind: 'expense' },
  { name: 'Salary', kind: 'income' },
  { name: 'Freelance', kind: 'income' },
  { name: 'Investment', kind: 'income' },
  { name: 'Gift', kind: 'income' },
  { name: 'Refund', kind: 'income' },
  { name: 'Income', kind: 'income' },
  { name: 'Other income', kind: 'income' },
] as const

export function kindForDirection(direction: 'in' | 'out'): CategoryKind {
  return direction === 'in' ? 'income' : 'expense'
}
