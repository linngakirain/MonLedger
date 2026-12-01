'use client'

import type { AssistantPresentation } from '@monledger/shared/schema/index'
import { CategoryChart } from '@/components/wallet/category-chart'
import { formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Title / subtitle / body layers for assistant visuals */
const titleClass = 'text-base font-bold tracking-tight text-foreground'
const subtitleClass = 'text-sm font-medium text-muted-foreground'
const bodyClass = 'text-sm font-normal text-foreground'
const metaClass = 'text-xs font-normal text-muted-foreground'
const metricClass =
  'mt-1 text-xl font-bold tabular-nums tracking-tight lg:text-2xl'

function TotalsRow({
  moneyIn,
  moneyOut,
  currency,
  label,
}: {
  moneyIn: number
  moneyOut: number
  currency: string
  label?: string
}) {
  const net = Math.round((moneyIn - moneyOut) * 100) / 100
  return (
    <div>
      {label != null ? <h2 className={titleClass}>{label}</h2> : null}
      <p className={cn(subtitleClass, label != null ? 'mt-1' : null)}>
        Income & spending
      </p>
      <dl className={cn('grid grid-cols-3 gap-3', bodyClass, 'mt-3')}>
        <div>
          <dt className={subtitleClass}>In</dt>
          <dd className={cn(metricClass, 'text-income')}>
            {formatMoney(moneyIn)}{' '}
            <span className="text-sm font-medium">{currency}</span>
          </dd>
        </div>
        <div>
          <dt className={subtitleClass}>Out</dt>
          <dd className={cn(metricClass, 'text-destructive')}>
            {formatMoney(moneyOut)}{' '}
            <span className="text-sm font-medium">{currency}</span>
          </dd>
        </div>
        <div>
          <dt className={subtitleClass}>Net</dt>
          <dd
            className={cn(metricClass, net < 0 ? 'text-destructive' : null)}
          >
            {formatMoney(net)}{' '}
            <span className="text-sm font-medium">{currency}</span>
          </dd>
        </div>
      </dl>
      <InOutBars moneyIn={moneyIn} moneyOut={moneyOut} />
    </div>
  )
}

function InOutBars({
  moneyIn,
  moneyOut,
}: {
  moneyIn: number
  moneyOut: number
}) {
  const max = Math.max(moneyIn, moneyOut, 0.01)
  return (
    <div className="mt-4 space-y-2" aria-hidden>
      <div className={cn('flex items-center gap-3', metaClass)}>
        <span className="text-income w-8 shrink-0">In</span>
        <div className="bg-muted h-2 min-w-0 flex-1">
          <div
            className="bg-income h-2 transition-[width] duration-300 ease-out"
            style={{ width: `${(moneyIn / max) * 100}%` }}
          />
        </div>
      </div>
      <div className={cn('flex items-center gap-3', metaClass)}>
        <span className="w-8 shrink-0">Out</span>
        <div className="bg-muted h-2 min-w-0 flex-1">
          <div
            className="bg-destructive h-2 transition-[width] duration-300 ease-out"
            style={{ width: `${(moneyOut / max) * 100}%` }}
          />
        </div>
      </div>
    </div>
  )
}

function GoalMeter({
  goal,
}: {
  goal: Extract<AssistantPresentation, { kind: 'goal_status' }>['goal']
}) {
  const savedRatio =
    goal.target <= 0 ? 0 : Math.min(1, Math.max(0, goal.saved / goal.target))
  const likelihood = Math.min(1, Math.max(0, goal.likelihoodPercent / 100))
  return (
    <div>
      <h2 className={titleClass}>{goal.name}</h2>
      <p className={cn(subtitleClass, 'mt-1')}>Goal progress</p>
      <p className={cn(metricClass)}>
        {formatMoney(goal.saved)}{' '}
        <span className="text-sm font-medium">{goal.currency}</span>
        <span className={cn(subtitleClass, 'mx-1.5 font-normal')}>of</span>
        {formatMoney(goal.target)}{' '}
        <span className="text-sm font-medium">{goal.currency}</span>
      </p>
      <div
        className="bg-muted mt-3 h-2 w-full"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(savedRatio * 100)}
        aria-label="Saved toward goal"
      >
        <div
          className="bg-foreground h-2 transition-[width] duration-300 ease-out"
          style={{ width: `${savedRatio * 100}%` }}
        />
      </div>
      <p className={cn(bodyClass, 'text-muted-foreground mt-2')}>
        {goal.reached
          ? 'Reached'
          : goal.deadlinePassed
            ? 'Deadline passed'
            : `${goal.likelihoodPercent}% funded`}
        {goal.need != null && goal.need > 0
          ? ` · ${formatMoney(goal.need)} ${goal.currency} to go`
          : null}
        {goal.requiredMonthly != null && !goal.reached
          ? ` · ~${formatMoney(goal.requiredMonthly)} ${goal.currency}/mo`
          : null}
      </p>
      {!goal.reached && !goal.deadlinePassed ? (
        <div className="mt-3">
          <p className={subtitleClass}>Likelihood</p>
          <div className="bg-muted mt-1.5 h-1.5 w-full">
            <div
              className="bg-foreground/70 h-1.5"
              style={{ width: `${likelihood * 100}%` }}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}

function CategoryTable({
  rows,
  currency,
  monthLabel,
  heading = 'Top spending',
}: {
  rows: { name: string; amount: number }[]
  currency: string
  monthLabel?: string
  heading?: string
}) {
  const chartRows: [string, number][] = rows.map((row) => [
    row.name,
    -Math.abs(row.amount),
  ])
  const largest = chartRows.reduce(
    (max, [, amount]) => Math.max(max, Math.abs(amount)),
    0,
  )
  return (
    <div>
      <h2 className={titleClass}>{heading}</h2>
      {monthLabel != null ? (
        <p className={cn(subtitleClass, 'mt-1')}>{monthLabel}</p>
      ) : (
        <p className={cn(subtitleClass, 'mt-1')}>By category</p>
      )}
      <div className="mt-3">
        <CategoryChart
          categories={chartRows}
          largestCategory={largest}
          currency={currency}
          title={null}
        />
      </div>
      <table className={cn('mt-4 w-full', bodyClass)}>
        <thead>
          <tr className="border-b text-left">
            <th className={cn(subtitleClass, 'py-2')}>Category</th>
            <th className={cn(subtitleClass, 'py-2 text-right')}>Spent</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-b">
              <td className="py-2">{row.name}</td>
              <td className="text-destructive py-2 text-right tabular-nums font-medium">
                {formatMoney(row.amount)} {currency}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function AssistantPresentationView({
  presentation,
}: {
  presentation: AssistantPresentation
}) {
  switch (presentation.kind) {
    case 'month_summary':
      return (
        <TotalsRow
          moneyIn={presentation.moneyIn}
          moneyOut={presentation.moneyOut}
          currency={presentation.currency}
          label={presentation.monthLabel}
        />
      )
    case 'category_total':
      return (
        <div>
          <h2 className={titleClass}>{presentation.category}</h2>
          <p className={cn(subtitleClass, 'mt-1')}>{presentation.monthLabel}</p>
          <p
            className={cn(
              metricClass,
              'mt-3',
              presentation.amount < 0 ? 'text-destructive' : 'text-income',
            )}
          >
            {formatMoney(presentation.amount)}{' '}
            <span className="text-sm font-medium">{presentation.currency}</span>
          </p>
        </div>
      )
    case 'top_categories':
      return (
        <CategoryTable
          rows={presentation.rows}
          currency={presentation.currency}
          monthLabel={presentation.monthLabel}
        />
      )
    case 'spend_vs_prior': {
      const max = Math.max(
        presentation.currentOut,
        presentation.priorOut,
        0.01,
      )
      return (
        <div>
          <h2 className={titleClass}>Spending vs prior month</h2>
          <p className={cn(subtitleClass, 'mt-1')}>Outflow comparison</p>
          <dl className={cn('mt-3 grid grid-cols-2 gap-4', bodyClass)}>
            <div>
              <dt className={subtitleClass}>{presentation.currentLabel}</dt>
              <dd className={cn(metricClass, 'text-destructive')}>
                {formatMoney(presentation.currentOut)}{' '}
                <span className="text-sm font-medium">
                  {presentation.currency}
                </span>
              </dd>
              <div className="bg-muted mt-2 h-2">
                <div
                  className="bg-destructive h-2"
                  style={{
                    width: `${(presentation.currentOut / max) * 100}%`,
                  }}
                />
              </div>
            </div>
            <div>
              <dt className={subtitleClass}>{presentation.priorLabel}</dt>
              <dd className={cn(metricClass, 'text-destructive')}>
                {formatMoney(presentation.priorOut)}{' '}
                <span className="text-sm font-medium">
                  {presentation.currency}
                </span>
              </dd>
              <div className="bg-muted mt-2 h-2">
                <div
                  className="bg-destructive h-2"
                  style={{
                    width: `${(presentation.priorOut / max) * 100}%`,
                  }}
                />
              </div>
            </div>
          </dl>
          <p className={cn(bodyClass, 'mt-3 tabular-nums')}>
            <span className={subtitleClass}>Delta</span>{' '}
            <span
              className={cn(
                'font-medium',
                presentation.delta > 0
                  ? 'text-destructive'
                  : presentation.delta < 0
                    ? 'text-foreground'
                    : 'text-muted-foreground',
              )}
            >
              {presentation.delta > 0 ? '+' : ''}
              {formatMoney(presentation.delta)} {presentation.currency}
            </span>
          </p>
        </div>
      )
    }
    case 'goal_status':
      return <GoalMeter goal={presentation.goal} />
    case 'wallet_balances':
      return (
        <div>
          <h2 className={titleClass}>Wallet balances</h2>
          <p className={cn(subtitleClass, 'mt-1')}>
            In {presentation.displayCurrency} where converted
          </p>
          <table className={cn('mt-3 w-full', bodyClass)}>
            <thead>
              <tr className="border-b text-left">
                <th className={cn(subtitleClass, 'py-2')}>Wallet</th>
                <th className={cn(subtitleClass, 'py-2 text-right')}>Balance</th>
                <th className={cn(subtitleClass, 'py-2 text-right')}>
                  {presentation.displayCurrency}
                </th>
              </tr>
            </thead>
            <tbody>
              {presentation.wallets.map((wallet) => (
                <tr key={wallet.name} className="border-b">
                  <td className="py-2 font-medium">{wallet.name}</td>
                  <td className="py-2 text-right tabular-nums">
                    {formatMoney(wallet.balance)} {wallet.currency}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {wallet.displayBalance == null
                      ? '—'
                      : `${formatMoney(wallet.displayBalance)} ${presentation.displayCurrency}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'advice': {
      const showTotal = typeof presentation.total === 'number'
      const showMonth =
        typeof presentation.moneyIn === 'number' &&
        typeof presentation.moneyOut === 'number'
      const showGoal = presentation.goal != null
      const topCategories = presentation.topCategories ?? []
      const trialBalance = presentation.trialBalance ?? []
      const months = presentation.months ?? []
      const spendVsPrior = presentation.spendVsPrior
      const showTb = showMonth && trialBalance.length > 0
      const showTop = topCategories.length > 0 && !showTb
      const showMonths = months.length > 0
      const showVsPrior = spendVsPrior != null
      if (
        !showTotal &&
        !showMonth &&
        !showGoal &&
        !showTop &&
        !showMonths &&
        !showVsPrior
      ) {
        return null
      }
      return (
        <div className="space-y-8">
          {showTotal ? (
            <div>
              <h2 className={titleClass}>Total savings</h2>
              <p className={cn(subtitleClass, 'mt-1')}>All wallets</p>
              <p className={metricClass}>
                {formatMoney(presentation.total!)}{' '}
                <span className="text-sm font-medium">
                  {presentation.displayCurrency}
                </span>
              </p>
              {presentation.need != null && presentation.need > 0 ? (
                <p className={cn(bodyClass, 'text-muted-foreground mt-2')}>
                  Still need {formatMoney(presentation.need)}{' '}
                  {presentation.displayCurrency}
                  {showGoal ? ` for ${presentation.goal!.name}` : ''}
                </p>
              ) : null}
            </div>
          ) : null}
          {showMonth ? (
            <TotalsRow
              moneyIn={presentation.moneyIn!}
              moneyOut={presentation.moneyOut!}
              currency={presentation.displayCurrency}
              label={presentation.monthLabel}
            />
          ) : null}
          {showTb ? (
            <div>
              <h2 className={titleClass}>By category</h2>
              <p className={cn(subtitleClass, 'mt-1')}>
                Net · {presentation.monthLabel}
              </p>
              <table className={cn('mt-3 w-full', bodyClass)}>
                <thead>
                  <tr className="border-b text-left">
                    <th className={cn(subtitleClass, 'py-2')}>Category</th>
                    <th className={cn(subtitleClass, 'py-2 text-right')}>Net</th>
                  </tr>
                </thead>
                <tbody>
                  {trialBalance.map((row) => (
                    <tr key={row.cat} className="border-b">
                      <td className="py-2">{row.cat}</td>
                      <td
                        className={cn(
                          'py-2 text-right tabular-nums font-medium',
                          row.net < 0 ? 'text-destructive' : 'text-income',
                        )}
                      >
                        {row.net > 0 ? '+' : ''}
                        {formatMoney(row.net)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {showVsPrior ? (
            <div>
              <h2 className={titleClass}>Vs prior month</h2>
              <p className={cn(subtitleClass, 'mt-1')}>
                Outflow · {spendVsPrior.priorLabel}
              </p>
              <p className={cn(metricClass, 'mt-2')}>
                {formatMoney(spendVsPrior.currentOut)}
                <span className={cn(subtitleClass, 'mx-1.5 font-normal')}>
                  → prior
                </span>
                {formatMoney(spendVsPrior.priorOut)}{' '}
                <span className="text-sm font-medium">
                  {presentation.displayCurrency}
                </span>
              </p>
              <p className={cn(bodyClass, 'mt-1 tabular-nums')}>
                <span className={subtitleClass}>Delta</span>{' '}
                <span className="font-medium">
                  {spendVsPrior.delta > 0 ? '+' : ''}
                  {formatMoney(spendVsPrior.delta)}
                </span>
              </p>
            </div>
          ) : null}
          {showGoal ? <GoalMeter goal={presentation.goal!} /> : null}
          {showTop ? (
            <CategoryTable
              rows={topCategories}
              currency={presentation.displayCurrency}
            />
          ) : null}
          {showMonths ? (
            <div>
              <h2 className={titleClass}>Months summary</h2>
              <p className={cn(subtitleClass, 'mt-1')}>Category net by month</p>
              <div className="mt-3 space-y-4">
                {months.map((month) => (
                  <div key={month.id}>
                    <p className={cn(bodyClass, 'font-medium')}>{month.id}</p>
                    {month.items.length === 0 ? (
                      <p className={cn(subtitleClass, 'mt-1')}>No activity</p>
                    ) : (
                      <ul className={cn(bodyClass, 'mt-1 space-y-0.5')}>
                        {month.items.slice(0, 6).map((item) => (
                          <li
                            key={`${month.id}-${item.cat}`}
                            className="flex justify-between gap-3 tabular-nums"
                          >
                            <span>{item.cat}</span>
                            <span
                              className={
                                item.net < 0 ? 'text-destructive' : 'text-income'
                              }
                            >
                              {item.net > 0 ? '+' : ''}
                              {formatMoney(item.net)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )
    }
    default:
      return null
  }
}
