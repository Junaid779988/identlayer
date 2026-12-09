import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { dealerSections } from '@/components/dealer/parts'
import { SurfaceFrame } from '@/components/shell/SurfaceFrame'
import { WorkspaceProviders } from '@/components/workspace/WorkspaceProviders'

/** The dealer's sales pages. Behind the workspace gate: sales staff, the officer and the owner. */
export default async function Layout({ children }: { children: ReactNode }) {
  const t = await getTranslations('dealer')
  const w = await getTranslations('workspace')
  return (
    <SurfaceFrame surface="workspace" sections={dealerSections(t, 'sales')}>
      <WorkspaceProviders closeLabel={w('toast.close')} regionLabel={w('toast.region')}>
        {children}
      </WorkspaceProviders>
    </SurfaceFrame>
  )
}
