import type { Metadata } from 'next'
import { Goals } from '@/components/goals/goals'

export const metadata: Metadata = {
  title: 'Goals · MonLedger',
}

export default function GoalsPage() {
  return <Goals />
}
