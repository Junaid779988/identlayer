import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { ConsoleProviders } from '@/components/console/ConsoleProviders'
import { dealerSections } from '@/components/dealer/parts'
import { engagementSections, sectorWords } from '@/components/sectors/engagement'
import { SurfaceFrame, type FrameSection } from '@/components/shell/SurfaceFrame'
import { consoleRail } from '@/config/nav'
import { consoleSector } from './rail'

/** The console's rail follows the organisation's sector pack (config/nav.ts consoleRail, sector pass): the brokerage's, the dealer officer's or the provider officer's. */
export default async function Layout({ children }: { children: ReactNode }) {
  const t = await getTranslations('console')
  const sector = await consoleSector()
  const kind = sector.kind
  const sections: FrameSection[] =
    kind === 'dealer'
      ? dealerSections(await getTranslations('dealer'), 'officer')
      : kind === 'provider'
        ? engagementSections(await sectorWords(sector.packId === 'ae.auditors' ? 'ae.auditors' : 'ae.csp'), sector.colour)
        : consoleRail('brokerage').map((group) => ({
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
