import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { ConsoleProviders } from '@/components/console/ConsoleProviders'
import { dealerSections } from '@/components/dealer/parts'
import { SurfaceFrame } from '@/components/shell/SurfaceFrame'

/** The dealer officer's pages. Behind the console gate, so sales staff get the calm "This area is for" page and nothing of it. */
export default async function Layout({ children }: { children: ReactNode }) {
  const t = await getTranslations('dealer')
  const c = await getTranslations('console')
  return (
    <SurfaceFrame surface="console" sections={dealerSections(t, 'officer')}>
      <ConsoleProviders closeLabel={c('toast.close')} regionLabel={c('toast.region')}>
        {children}
      </ConsoleProviders>
    </SurfaceFrame>
  )
}
