import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { SurfaceFrame } from '@/components/shell/SurfaceFrame'
import { WorkspaceProviders } from '@/components/workspace/WorkspaceProviders'
import { NAV } from '@/config/nav'

export default async function Layout({ children }: { children: ReactNode }) {
  const t = await getTranslations('workspace')
  const sections = NAV.workspace.map((group) => ({
    id: group.id,
    ...(group.labelled ? { label: t(`nav.${group.id}` as never) } : {}),
    ...('sector' in group && group.sector ? { sector: group.sector } : {}),
    items: group.items.map((item) => ({ ...item, label: t(`nav.${item.id}`) })),
  }))
  return (
    <SurfaceFrame surface="workspace" sections={sections}>
      <WorkspaceProviders closeLabel={t('toast.close')} regionLabel={t('toast.region')}>
        {children}
      </WorkspaceProviders>
    </SurfaceFrame>
  )
}
