import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { ConsoleProviders } from '@/components/console/ConsoleProviders'
import { dealerSections } from '@/components/dealer/parts'
import { SurfaceFrame, type FrameSection } from '@/components/shell/SurfaceFrame'
import { NAV } from '@/config/nav'
import { consoleRailKind } from './rail'

export default async function Layout({ children }: { children: ReactNode }) {
  const t = await getTranslations('console')
  const kind = await consoleRailKind()
  const sections: FrameSection[] =
    kind === 'dealer'
      ? dealerSections(await getTranslations('dealer'), 'officer')
      : NAV.console.map((group) => ({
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
