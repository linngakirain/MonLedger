import type { Metadata } from 'next'
import { Settings } from '@/components/settings/settings'

export const metadata: Metadata = {
  title: 'Settings · MonLedger',
}

export default function SettingsPage() {
  return <Settings />
}
