import type { Metadata } from 'next'
import { Summary } from '@/components/summary/summary'

export const metadata: Metadata = {
  title: 'Summary · MonLedger',
}

export default function SummaryPage() {
  return <Summary />
}
