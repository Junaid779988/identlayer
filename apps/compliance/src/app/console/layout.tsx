import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { ConsoleProviders } from '@/components/console/ConsoleProviders'
import { SurfaceFrame } from '@/components/shell/SurfaceFrame'
import { consoleRail } from '@/config/nav'
import { getPageContext } from '@/server/context'
import { inDealerWorkspace } from '@/server/usecases'

/** Whether the organisation in hand works in the dealer workspace, so the console's way out leads back there. Anyone not let in answers no; the frame and the page run their own gates. */
async function workspaceOf(): Promise<'brokerage' | 'dealer'> {
  try {
    const page = await getPageContext('console')
    if (page === null) return 'brokerage'
    return (await inDealerWorkspace(page.ctx)) ? 'dealer' : 'brokerage'
  } catch {
    /* A refusal here (not a dealer, or emergency access) is the page's to show, under console/error.tsx, not the layout's. */
    return 'brokerage'
  }
}

export default async function Layout({ children }: { children: ReactNode }) {
  const t = await getTranslations('console')
  const sections = consoleRail(await workspaceOf()).map((group) => ({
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
