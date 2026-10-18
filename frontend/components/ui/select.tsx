import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'border-input bg-background box-border h-12 w-full appearance-none border bg-[length:0.7rem] bg-[position:right_0.75rem_center] bg-no-repeat px-3 pr-8 text-base leading-[3rem] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 lg:h-10 lg:text-sm lg:leading-10',
        "bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20viewBox=%270%200%2012%208%27%3E%3Cpath%20fill=%27%23737373%27%20d=%27M1%201l5%205%205-5%27/%3E%3C/svg%3E')]",
        className,
      )}
      {...props}
    />
  )
}
