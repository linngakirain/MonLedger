import type { Pool } from 'pg'
import { goalProgress } from '../../../shared/ledger/goalProgress.ts'
import {
  fromCents,
  roundMoney,
  subMoney,
  toCents,
} from '../../../shared/ledger/money.ts'
import { convertAmount, unitRate } from '../../routes/ledger/rates.ts'

export type AssistantLine = {
  ts: string
  debit: number
  credit: number
  category: string
  currency: string
}

export type GoalRow = {
  name: string
  target: number
  currency: string
  completion: string
  createdAt: string
}

function mapLines(
  rows: {
    ts: unknown
    debit: unknown
    credit: unknown
    category: unknown
    currency: unknown
  }[],
): AssistantLine[] {
  return rows.map((row) => ({
    ts: String(row.ts),
    debit: roundMoney(Number(row.debit)),
    credit: roundMoney(Number(row.credit)),
    category: String(row.category),
    currency: String(row.currency || 'HKD'),
  }))
}

export function monthName(month: string) {
  const year = Number(month.slice(0, 4))
  const part = Number(month.slice(5, 7))
  const names = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ]
  return `${names[part - 1] ?? month} ${year}`
}

export function priorMonth(month: string) {
  const year = Number(month.slice(0, 4))
  const part = Number(month.slice(5, 7))
  if (part <= 1) {
    return `${year - 1}-12`
  }
  return `${year}-${String(part - 1).padStart(2, '0')}`
}

/** Convert lines to a single currency using one rate fetch per source currency. */
export async function convertLines(
  lines: AssistantLine[],
  toCurrency: string,
): Promise<{ ts: string; debit: number; credit: number }[] | null> {
  const rates = new Map<string, number>()
  for (const line of lines) {
    if (rates.has(line.currency)) {
      continue
    }
    const rate = await unitRate(line.currency, toCurrency)
    if (rate == null) {
      return null
    }
    rates.set(line.currency, rate)
  }
  return lines.map((line) => {
    const amount = line.debit > 0 ? line.debit : -line.credit
    const rate = rates.get(line.currency) ?? 1
    const value = fromCents(Math.round(amount * rate * 100))
    return {
      ts: line.ts,
      debit: value > 0 ? value : 0,
      credit: value < 0 ? -value : 0,
    }
  })
}

export async function loadMonthLines(
  db: Pool,
  userId: number,
  monthKey: string,
  category?: string,
): Promise<AssistantLine[]> {
  const result =
    category == null
      ? await db.query(
          `SELECT to_char(t.ts, 'YYYYMMDDHH24MI') AS ts, t.debit, t.credit, t.category, w.currency
           FROM transactions t
           JOIN wallets w ON w.wallet_id = t.wallet_id
           WHERE t.user_id = $1 AND to_char(t.ts, 'YYYYMM') = $2`,
          [userId, monthKey],
        )
      : await db.query(
          `SELECT to_char(t.ts, 'YYYYMMDDHH24MI') AS ts, t.debit, t.credit, t.category, w.currency
           FROM transactions t
           JOIN wallets w ON w.wallet_id = t.wallet_id
           WHERE t.user_id = $1 AND to_char(t.ts, 'YYYYMM') = $2 AND t.category = $3`,
          [userId, monthKey, category],
        )
  return mapLines(result.rows)
}

export async function loadMonthsLines(
  db: Pool,
  userId: number,
  monthKeys: string[],
): Promise<AssistantLine[]> {
  if (monthKeys.length === 0) {
    return []
  }
  const result = await db.query(
    `SELECT to_char(t.ts, 'YYYYMMDDHH24MI') AS ts, t.debit, t.credit, t.category, w.currency
     FROM transactions t
     JOIN wallets w ON w.wallet_id = t.wallet_id
     WHERE t.user_id = $1 AND to_char(t.ts, 'YYYYMM') = ANY($2::text[])`,
    [userId, monthKeys],
  )
  return mapLines(result.rows)
}

export function recentMonthKeys(month: string, count = 3) {
  const keys: string[] = []
  let cursor = month
  for (let i = 0; i < count; i++) {
    keys.push(cursor.replace('-', ''))
    cursor = priorMonth(cursor)
  }
  return keys.reverse()
}

export async function categoryNetFacts(
  lines: AssistantLine[],
  currency: string,
): Promise<{ name: string; net: number }[] | null> {
  const converted = await convertLines(lines, currency)
  if (converted == null) {
    return null
  }
  const nets = new Map<string, number>()
  for (let i = 0; i < lines.length; i++) {
    const money = converted[i]
    const name = lines[i]?.category ?? ''
    if (money == null || name === '') {
      continue
    }
    const deltaCents = toCents(money.debit) - toCents(money.credit)
    nets.set(name, (nets.get(name) ?? 0) + deltaCents)
  }
  return [...nets.entries()]
    .map(([name, cents]) => ({ name, net: fromCents(cents) }))
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
}

export async function loadLinesSince(
  db: Pool,
  userId: number,
  yyyymmdd: string,
): Promise<AssistantLine[]> {
  const result = await db.query(
    `SELECT to_char(t.ts, 'YYYYMMDDHH24MI') AS ts, t.debit, t.credit, t.category, w.currency
     FROM transactions t
     JOIN wallets w ON w.wallet_id = t.wallet_id
     WHERE t.user_id = $1 AND to_char(t.ts, 'YYYYMMDD') >= $2`,
    [userId, yyyymmdd],
  )
  return mapLines(result.rows)
}

export async function monthTotals(
  lines: AssistantLine[],
  currency: string,
): Promise<{ moneyIn: number; moneyOut: number } | null> {
  const converted = await convertLines(lines, currency)
  if (converted == null) {
    return null
  }
  let moneyInCents = 0
  let moneyOutCents = 0
  for (const line of converted) {
    moneyInCents += toCents(line.debit)
    moneyOutCents += toCents(line.credit)
  }
  return {
    moneyIn: fromCents(moneyInCents),
    moneyOut: fromCents(moneyOutCents),
  }
}

export async function categoryTotal(
  lines: AssistantLine[],
  currency: string,
): Promise<number | null> {
  const converted = await convertLines(lines, currency)
  if (converted == null) {
    return null
  }
  // Match topCategoryFacts: category "spend" is outflow (credit) for expense lines.
  // For income categories the filtered lines are credits into income; use abs net so
  // both expense and income category questions return a positive amount.
  let outflowCents = 0
  let inflowCents = 0
  for (const line of converted) {
    outflowCents += toCents(line.credit)
    inflowCents += toCents(line.debit)
  }
  return fromCents(outflowCents >= inflowCents ? outflowCents : inflowCents)
}

export async function goalStatusFacts(
  goal: GoalRow,
  lines: AssistantLine[],
  today: string,
) {
  if (goal.currency === '' || goal.completion === '') {
    return { error: 'incomplete' as const }
  }
  const converted = await convertLines(lines, goal.currency)
  if (converted == null) {
    return { error: 'rates' as const }
  }
  const progress = goalProgress(goal, converted, today)
  return {
    error: null as null,
    goal: goal.name,
    currency: goal.currency,
    target: goal.target,
    saved: progress.saved,
    reached: progress.reached,
    deadlinePassed: progress.deadlinePassed,
    likelihood: progress.likelihood,
    requiredMonthly: progress.requiredMonthly,
    projected: progress.projected,
    daysLeft: progress.daysLeft,
  }
}

export async function walletBalanceFacts(db: Pool, userId: number) {
  const [walletRows, displayRows] = await Promise.all([
    db.query(
      `SELECT w.name, w.currency,
              COALESCE((
                SELECT SUM(t.debit - t.credit)
                FROM transactions t
                WHERE t.wallet_id = w.wallet_id
              ), 0) AS balance
       FROM wallets w
       WHERE w.user_id = $1
       ORDER BY w.wallet_id`,
      [userId],
    ),
    db.query('SELECT display_currency FROM users WHERE user_id = $1', [
      userId,
    ]),
  ])
  const displayCurrency =
    (displayRows.rows[0]?.display_currency as string | null) || 'HKD'
  const wallets: {
    name: string
    balance: number
    currency: string
    displayBalance: number | null
  }[] = []
  for (const row of walletRows.rows) {
    const balance = roundMoney(Number(row.balance))
    const currency = (row.currency as string | null) || 'HKD'
    const converted = await convertAmount(balance, currency, displayCurrency)
    if (converted == null) {
      return null
    }
    wallets.push({
      name: String(row.name),
      balance,
      currency,
      displayBalance: roundMoney(converted),
    })
  }
  return { displayCurrency, wallets }
}

export async function topCategoryFacts(
  lines: AssistantLine[],
  currency: string,
  limit = 5,
): Promise<{ name: string; spent: number }[] | null> {
  const converted = await convertLines(lines, currency)
  if (converted == null) {
    return null
  }
  const spent = new Map<string, number>()
  for (let i = 0; i < lines.length; i++) {
    const credit = converted[i]?.credit ?? 0
    if (credit <= 0) {
      continue
    }
    const name = lines[i]?.category ?? ''
    spent.set(name, (spent.get(name) ?? 0) + toCents(credit))
  }
  return [...spent.entries()]
    .map(([name, cents]) => ({ name, spent: fromCents(cents) }))
    .sort((a, b) => b.spent - a.spent)
    .slice(0, limit)
}

export async function spendVsPriorFacts(
  currentLines: AssistantLine[],
  priorLines: AssistantLine[],
  currency: string,
): Promise<{
  currentOut: number
  priorOut: number
  delta: number
} | null> {
  const current = await monthTotals(currentLines, currency)
  const prior = await monthTotals(priorLines, currency)
  if (current == null || prior == null) {
    return null
  }
  return {
    currentOut: current.moneyOut,
    priorOut: prior.moneyOut,
    delta: subMoney(current.moneyOut, prior.moneyOut),
  }
}
