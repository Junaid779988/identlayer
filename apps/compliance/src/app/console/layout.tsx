import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { ConsoleProviders } from '@/components/console/ConsoleProviders'
import { SurfaceFrame } from '@/components/shell/SurfaceFrame'
import { NAV } from '@/config/nav'

export default async function Layout({ children }: { children: ReactNode }) {
  const t = await getTranslations('console')
  const sections = NAV.console.map((group) => ({
    id: group.id,
    ...(group.labelled ? { label: t(`nav.${group.id}` as never) } : {}),
    ...('sector' in group && group.sector ? { sector: group.sector } : {}),
    items: group.items.map((item) => ({ ...item, label: t(`nav.${item.id}`) })),
  }))
  return (
    <SurfaceFrame surface="console" sections={sections}>
      <ConsoleProviders closeLabel={t('toast.close')} regionLabel={t('toast.region')}>
        {children}
      </ConsoleProviders>
    </SurfaceFrame>
  )
}
