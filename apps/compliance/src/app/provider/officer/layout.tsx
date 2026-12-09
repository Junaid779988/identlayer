import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { ConsoleProviders } from '@/components/console/ConsoleProviders'
import { engagementSections, loadEngagementWorkspace, sectorWords } from '@/components/sectors/engagement'
import { SurfaceFrame } from '@/components/shell/SurfaceFrame'
import { getPageContext } from '@/server/context'

/** The officer's engagement files. Behind the console gate, so staff get the calm "This area is for" page and nothing of it. */
export default async function Layout({ children }: { children: ReactNode }) {
  const page = await getPageContext('console')
  const view = page === null ? null : await loadEngagementWorkspace(page.ctx)
  const t = await sectorWords(view?.packId ?? 'ae.csp')
  const c = await getTranslations('console')
  return (
    <SurfaceFrame surface="console" sections={view === null ? [] : engagementSections(t, view.sector)}>
      <ConsoleProviders closeLabel={c('toast.close')} regionLabel={c('toast.region')}>
        {children}
      </ConsoleProviders>
    </SurfaceFrame>
  )
}
