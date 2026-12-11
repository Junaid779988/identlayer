import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { AccountProviders } from '@/components/account/AccountProviders'
import { SurfaceFrame } from '@/components/shell/SurfaceFrame'
import { sectorOf } from '@/components/console/sectorNouns'
import type { ConsoleSectorKind } from '@/config/console-sector'
import { deskRailKeeps } from '@/config/desk-console-sector'
import { NAV } from '@/config/nav'
import { getPageContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'
import { consoleGate } from './console/parts'

/**
 * The open client's kind of console, for the rail (desk pass): read only when
 * a client is open and this officer may work in its console (consoleGate), so
 * the rail says nothing about a client the officer cannot open. A brokerage
 * otherwise. Any refusal here is the page's to show, not the layout's.
 */
async function railSector(): Promise<ConsoleSectorKind> {
  try {
    const client = await deskClientInSession()
    if (client.orgId === undefined) return 'brokerage'
    const page = await getPageContext('desk', client)
    if (page === null) return 'brokerage'
    if ((await consoleGate(page.ctx)).state !== 'open') return 'brokerage'
    return (await sectorOf(page.ctx)).kind
  } catch {
    return 'brokerage'
  }
}

export default async function Layout({ children }: { children: ReactNode }) {
  const t = await getTranslations('desk')
  /* Desk pass: for a dealer or provider client, the rail keeps only the client console pages the desk keeps for that sector (config/desk-console-sector.ts); the rest would lead home through a redirect. */
  const sector = await railSector()
  const sections = NAV.desk.map((group) => ({
    id: group.id,
    ...(group.labelled ? { label: t(`nav.${group.id}` as never) } : {}),
    ...('sector' in group && group.sector ? { sector: group.sector } : {}),
    items: group.items.filter((item) => deskRailKeeps(item.href, sector)).map((item) => ({ ...item, label: t(`nav.${item.id}`) })),
  }))
  return (
    <SurfaceFrame surface="desk" sections={sections}>
      <AccountProviders closeLabel={t('toastClose')} regionLabel={t('toastRegion')}>
        {children}
      </AccountProviders>
    </SurfaceFrame>
  )
}
