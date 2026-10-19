import { Suspense } from 'react'
import type { Metadata } from 'next'
import { WalletHistory } from '@/components/wallet/wallet'

export const metadata: Metadata = {
  title: 'Wallet · MonLedger',
}

export default function WalletPage({
  params,
}: PageProps<'/wallets/[walletId]'>) {
  return (
    <Suspense
      fallback={
        <main className="text-muted-foreground flex min-h-dvh items-center justify-center text-sm">
          Loading
        </main>
      }
    >
      <WalletRoute params={params} />
    </Suspense>
  )
}

async function WalletRoute({
  params,
}: {
  params: PageProps<'/wallets/[walletId]'>['params']
}) {
  const { walletId } = await params
  return <WalletHistory walletId={walletId} />
}
