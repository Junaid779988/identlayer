import type { Sector } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import type { NavIcon } from '../../config/nav'
import { surfaceAllows, type SurfaceId } from '../../server/access'
import { isOwnOrganisationSuspended } from '../../server/context'
import { requireRole } from '../../server/session'
import { signOutAction } from '../../server/session-actions'
import { BrandMark } from '../BrandMark'
import { NotForYou, Paused } from './NotForYou'
import { SurfaceShell } from './SurfaceShell'

export interface FrameSection {
  id: string
  label?: string
  sector?: Sector
  items: { id: string; label: string; href: string; icon: NavIcon; requires?: SurfaceId }[]
}

/**
 * What every surface layout renders. It runs the surface's gate before
 * anything else:
 *  - signed out: to the sign-in page
 *  - wrong role: the calm "This area is for ..." page, with no rail, so
 *    nothing about the surface shows
 *  - allowed: the shell with the rail
 */
export async function SurfaceFrame({ surface, sections, children }: { surface: SurfaceId; sections: FrameSection[]; children: ReactNode }) {
  const gate = await requireRole(surface)
  if (!gate.ok) {
    if (gate.reason === 'signed_out') redirect('/sign-in')
    return <NotForYou surface={surface} user={gate.user} reason={gate.reason} />
  }
  const user = gate.user
  const t = await getTranslations('common')
  /* A suspended organisation: one calm page, no rail, nothing from the surface. Every page and action refuses on its own as well. */
  if (await isOwnOrganisationSuspended(user)) return <Paused user={user} />
  const visible = sections
    .map((group) => ({
      id: group.id,
      ...(group.label !== undefined ? { label: group.label } : {}),
      ...(group.sector !== undefined ? { sector: group.sector } : {}),
      items: group.items
        .filter((item) => item.requires === undefined || surfaceAllows(item.requires, user))
        .map(({ id, label, href, icon }) => ({ id, label, href, icon })),
    }))
    .filter((group) => group.items.length > 0)
  return (
    <SurfaceShell
      brand={<BrandMark />}
      brandCollapsed={<BrandMark variant="mark" size={32} />}
      sections={visible}
      person={{ name: user.displayName, detail: user.orgName }}
      signOut={signOutAction}
      labels={{
        navigation: t('shell.navigation'),
        collapse: t('shell.collapse'),
        expand: t('shell.expand'),
        openMenu: t('shell.openMenu'),
        closeMenu: t('shell.closeMenu'),
        skipToContent: t('shell.skipToContent'),
        signOut: t('shell.signOut'),
        signedInAs: t('shell.signedInAs', { name: user.displayName }),
        search: t('shell.search'),
        paletteTitle: t('shell.paletteTitle'),
        palettePlaceholder: t('shell.palettePlaceholder'),
        paletteEmpty: t('shell.paletteEmpty'),
        paletteGoTo: t('shell.paletteGoTo'),
        paletteAccount: t('shell.paletteAccount'),
      }}
    >
      {children}
    </SurfaceShell>
  )
}
