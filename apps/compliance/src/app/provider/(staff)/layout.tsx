import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { engagementSections, loadEngagementWorkspace, sectorWords } from '@/components/sectors/engagement'
import { SurfaceFrame } from '@/components/shell/SurfaceFrame'
import { WorkspaceProviders } from '@/components/workspace/WorkspaceProviders'
import { getPageContext } from '@/server/context'

/**
 * The engagement workspace for staff of a corporate service provider or an
 * accounting firm (M13). Behind the workspace gate. The rail takes the words
 * and colour of the organisation's pack; the pages gate themselves as well.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  const page = await getPageContext('workspace')
  const view = page === null ? null : await loadEngagementWorkspace(page.ctx)
  const t = await sectorWords(view?.packId ?? 'ae.csp')
  const w = await getTranslations('workspace')
  return (
    <SurfaceFrame surface="workspace" sections={view === null ? [] : engagementSections(t, view.sector)}>
      <WorkspaceProviders closeLabel={w('toast.close')} regionLabel={w('toast.region')}>
        {children}
      </WorkspaceProviders>
    </SurfaceFrame>
  )
}
