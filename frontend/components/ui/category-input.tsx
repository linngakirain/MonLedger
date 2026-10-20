'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'

export function CategoryInput({
  id,
  value,
  categories,
  onChange,
}: {
  id: string
  value: string
  categories: string[]
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const query = value.trim().toLowerCase()
  const matches = categories.filter((item) =>
    query.length === 0 ? true : item.toLowerCase().includes(query),
  )
  return (
    <div className="relative">
      <Input
        id={id}
        value={value}
        maxLength={40}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          onChange(event.target.value)
          setOpen(true)
        }}
      />
      {open && matches.length > 0 ? (
        <ul className="bg-card absolute z-20 mt-1 max-h-44 w-full overflow-y-auto border">
          {matches.map((item) => (
            <li key={item}>
              <button
                type="button"
                className="hover:bg-muted block min-h-11 w-full px-3 text-left text-sm"
                onPointerDown={(event) => {
                  event.preventDefault()
                  onChange(item)
                  setOpen(false)
                }}
              >
                {item}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
