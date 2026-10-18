import { cn } from '@/lib/utils'

export function FormError({
  message,
  className,
}: {
  message: string
  className?: string
}) {
  if (message.length === 0) {
    return null
  }

  return (
    <p role="alert" className={cn('text-destructive text-sm', className)}>
      {message}
    </p>
  )
}
