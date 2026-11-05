'use client'

import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import type { Transaction } from '@monledger/shared/schema/index'
import { formatMoney, formatTime, transactionAmount } from '@/lib/format'

export function TransactionList({
  transactions,
  emptyLabel,
  editingTransactionId,
  onEdit,
  onDelete,
}: {
  transactions: Transaction[]
  emptyLabel: string
  editingTransactionId: number | null
  onEdit: (transaction: Transaction) => void
  onDelete: (entryId: number) => void
}) {
  const [menu, setMenu] = useState<{
    x: number
    y: number
    transaction: Transaction
  } | null>(null)
  const longPressTimer = useRef<number | null>(null)

  function clearLongPress() {
    if (longPressTimer.current != null) {
      window.clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
  }

  function openMenu(transaction: Transaction, x: number, y: number) {
    setMenu({
      transaction,
      x: Math.max(8, Math.min(x, window.innerWidth - 160 - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - 96 - 8)),
    })
  }

  function recordProps(transaction: Transaction) {
    return {
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        event.preventDefault()
        openMenu(transaction, event.clientX, event.clientY)
      },
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === 'mouse') {
          return
        }
        clearLongPress()
        const x = event.clientX
        const y = event.clientY
        longPressTimer.current = window.setTimeout(() => {
          openMenu(transaction, x, y)
        }, 500)
      },
      onPointerUp: clearLongPress,
      onPointerLeave: clearLongPress,
      onPointerCancel: clearLongPress,
    }
  }

  useEffect(() => {
    if (menu == null) {
      return
    }
    function close() {
      setMenu(null)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenu(null)
      }
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])

  useEffect(() => {
    return () => {
      clearLongPress()
    }
  }, [])

  if (transactions.length === 0) {
    return <p className="text-muted-foreground mt-6 text-sm">{emptyLabel}</p>
  }

  return (
    <>
      <ul className="mt-6 lg:hidden">
        {transactions.map((transaction) => {
          const lineAmount = transactionAmount(transaction)
          const selected =
            editingTransactionId === transaction.transactionId ||
            menu?.transaction.transactionId === transaction.transactionId
          return (
            <li
              key={transaction.transactionId}
              className={`border-b py-3 ${selected ? 'bg-muted' : ''}`}
              {...recordProps(transaction)}
            >
              <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                <span className="shrink-0 tabular-nums whitespace-nowrap">
                  {formatTime(transaction.ts)}
                </span>
                <span
                  className={`shrink-0 text-right tabular-nums ${
                    lineAmount < 0 ? 'text-destructive' : 'text-income'
                  }`}
                >
                  {formatMoney(lineAmount)}
                </span>
              </p>
              <p className="mt-1 text-sm break-words">{transaction.category}</p>
              {transaction.remark ? (
                <p className="text-muted-foreground mt-1 text-sm">
                  {transaction.remark}
                </p>
              ) : null}
              <div className="mt-2 flex items-center gap-4">
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
                  onClick={(event) => {
                    event.stopPropagation()
                    onEdit(transaction)
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="text-destructive inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
                  onClick={(event) => {
                    event.stopPropagation()
                    void onDelete(transaction.entryId)
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  Delete
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="mt-6 hidden min-w-0 overflow-x-auto lg:block">
        <table className="w-full table-fixed border-collapse text-left text-sm">
          <thead className="text-muted-foreground border-b text-xs uppercase">
            <tr>
              <th className="w-[24%] py-2 pr-4 text-left font-medium">Time</th>
              <th className="w-[20%] py-2 pr-4 text-left font-medium">
                Category
              </th>
              <th className="w-40 py-2 pr-8 text-right font-medium">Amount</th>
              <th className="py-2 pl-4 text-left font-medium">Remark</th>
              <th className="w-28 py-2 pl-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((transaction) => {
              const lineAmount = transactionAmount(transaction)
              const selected =
                editingTransactionId === transaction.transactionId ||
                menu?.transaction.transactionId === transaction.transactionId
              return (
                <tr
                  key={transaction.transactionId}
                  className="border-b"
                  {...recordProps(transaction)}
                >
                  <td
                    className={`py-3 pr-4 text-left tabular-nums ${selected ? 'bg-muted' : ''}`}
                  >
                    {formatTime(transaction.ts)}
                  </td>
                  <td
                    className={`truncate py-3 pr-4 text-left ${selected ? 'bg-muted' : ''}`}
                  >
                    {transaction.category}
                  </td>
                  <td
                    className={`w-40 py-3 pr-8 text-right tabular-nums ${
                      selected ? 'bg-muted' : ''
                    } ${lineAmount < 0 ? 'text-destructive' : 'text-income'}`}
                  >
                    {formatMoney(lineAmount)}
                  </td>
                  <td
                    className={`truncate py-3 pl-4 text-left ${selected ? 'bg-muted' : ''}`}
                  >
                    {transaction.remark}
                  </td>
                  <td
                    className={`py-3 pl-4 text-right ${selected ? 'bg-muted' : ''}`}
                  >
                    <button
                      type="button"
                      className="inline-flex min-h-9 items-center text-sm font-medium underline-offset-4 hover:underline"
                      onClick={(event) => {
                        event.stopPropagation()
                        onEdit(transaction)
                      }}
                      onPointerDown={(event) => event.stopPropagation()}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="text-destructive ml-3 inline-flex min-h-9 items-center text-sm font-medium underline-offset-4 hover:underline"
                      onClick={(event) => {
                        event.stopPropagation()
                        void onDelete(transaction.entryId)
                      }}
                      onPointerDown={(event) => event.stopPropagation()}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {menu == null ? null : (
        <div
          role="menu"
          className="bg-card fixed z-50 min-w-40 border py-1 shadow-md"
          style={{ left: menu.x, top: menu.y }}
          onPointerDown={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <button
            type="button"
            role="menuitem"
            className="hover:bg-muted block min-h-11 w-full px-3 text-left text-sm"
            onClick={() => {
              onEdit(menu.transaction)
              setMenu(null)
            }}
          >
            Edit
          </button>
          <button
            type="button"
            role="menuitem"
            className="text-destructive hover:bg-muted block min-h-11 w-full px-3 text-left text-sm"
            onClick={() => {
              const entryId = menu.transaction.entryId
              setMenu(null)
              void onDelete(entryId)
            }}
          >
            Delete
          </button>
        </div>
      )}
    </>
  )
}
