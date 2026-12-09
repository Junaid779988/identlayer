/**
 * The rail of each signed-in surface (brief 7.6). One place, so the layout,
 * the command palette, the "not built yet" pages and the tests agree.
 *
 * `built: false` means the route exists only as a "not built yet" page served
 * by the surface's catch-all route. Turn it to true when the real page lands.
 * Labels live in the surface's messages under `nav.<id>`.
 */
import type { Sector } from '@identlayer/ui'
import type { SurfaceId } from '../server/access'

export type ShellSurface = Exclude<SurfaceId, 'billing'>

export const SURFACE_BASE: Record<ShellSurface, string> = {
  workspace: '/app',
  console: '/console',
  developer: '/developer',
  desk: '/desk',
  admin: '/admin',
}

export type NavIcon =
  | 'home' | 'deals' | 'parties' | 'team' | 'settings' | 'billing' | 'console' | 'matches' | 'decisions' | 'reports' | 'monitoring'
  | 'risk' | 'policies' | 'training' | 'inspection' | 'audit' | 'files' | 'projects' | 'brokers' | 'clients' | 'queue'
  | 'organisations' | 'approvals' | 'plans' | 'usage' | 'packs' | 'lists' | 'emergency' | 'workspace'

interface Item<Id extends string> {
  id: Id
  href: string
  icon: NavIcon
  built: boolean
  /** Shown only to people who may open this other surface. */
  requires?: SurfaceId
}
interface Section<SectionId extends string, Id extends string> {
  id: SectionId
  /** False for the first, unnamed group. */
  labelled: boolean
  /** The sector dot beside the section name. */
  sector?: Sector
  items: readonly Item<Id>[]
}
const section = <S extends string, I extends string>(value: Section<S, I>): Section<S, I> => value

export const NAV = {
  workspace: [
    section({ id: 'sectionHome', labelled: false, items: [{ id: 'home', href: '/app', icon: 'home', built: true }] }),
    section({
      id: 'sectionRealEstate',
      labelled: true,
      sector: 'lagoon',
      items: [
        { id: 'deals', href: '/app/deals', icon: 'deals', built: true },
        { id: 'parties', href: '/app/parties', icon: 'parties', built: true },
      ],
    }),
    section({
      id: 'sectionOrganisation',
      labelled: true,
      items: [
        { id: 'team', href: '/app/team', icon: 'team', built: true },
        { id: 'settings', href: '/app/settings', icon: 'settings', built: true },
        { id: 'billing', href: '/app/billing', icon: 'billing', built: true, requires: 'billing' },
        { id: 'console', href: '/console', icon: 'console', built: true, requires: 'console' },
      ],
    }),
  ],
  console: [
    section({ id: 'sectionHome', labelled: false, items: [{ id: 'home', href: '/console', icon: 'home', built: true }] }),
    section({
      id: 'sectionReview',
      labelled: true,
      sector: 'lagoon',
      items: [
        { id: 'matches', href: '/console/matches', icon: 'matches', built: true },
        { id: 'parties', href: '/console/parties', icon: 'parties', built: true },
        { id: 'decisions', href: '/console/decisions', icon: 'decisions', built: true },
      ],
    }),
    section({
      id: 'sectionReports',
      labelled: true,
      sector: 'lagoon',
      items: [
        { id: 'reports', href: '/console/reports', icon: 'reports', built: true },
        { id: 'monitoring', href: '/console/monitoring', icon: 'monitoring', built: true },
      ],
    }),
    section({
      id: 'sectionProgramme',
      labelled: true,
      items: [
        { id: 'risk', href: '/console/risk', icon: 'risk', built: false },
        { id: 'policies', href: '/console/policies', icon: 'policies', built: false },
        { id: 'training', href: '/console/training', icon: 'training', built: false },
      ],
    }),
    section({
      id: 'sectionRecords',
      labelled: true,
      items: [
        { id: 'inspection', href: '/console/inspection', icon: 'inspection', built: false },
        { id: 'audit', href: '/console/audit', icon: 'audit', built: true },
        { id: 'workspace', href: '/app', icon: 'workspace', built: true, requires: 'workspace' },
      ],
    }),
  ],
  developer: [
    section({
      id: 'sectionRealEstate',
      labelled: true,
      sector: 'lagoon',
      items: [
        { id: 'files', href: '/developer', icon: 'files', built: true },
        { id: 'projects', href: '/developer/projects', icon: 'projects', built: true },
        { id: 'brokers', href: '/developer/brokers', icon: 'brokers', built: true },
      ],
    }),
    section({ id: 'sectionOrganisation', labelled: true, items: [{ id: 'settings', href: '/developer/settings', icon: 'settings', built: true }] }),
  ],
  desk: [
    section({
      id: 'sectionDesk',
      labelled: true,
      items: [
        { id: 'clients', href: '/desk', icon: 'clients', built: true },
        { id: 'queue', href: '/desk/queue', icon: 'queue', built: true },
      ],
    }),
  ],
  admin: [
    section({
      id: 'sectionTenants',
      labelled: true,
      items: [
        { id: 'organisations', href: '/admin', icon: 'organisations', built: true },
        { id: 'approvals', href: '/admin/approvals', icon: 'approvals', built: true },
        { id: 'plans', href: '/admin/plans', icon: 'plans', built: true },
        { id: 'usage', href: '/admin/usage', icon: 'usage', built: true },
      ],
    }),
    section({
      id: 'sectionPlatform',
      labelled: true,
      items: [
        { id: 'packs', href: '/admin/packs', icon: 'packs', built: true },
        { id: 'lists', href: '/admin/lists', icon: 'lists', built: true },
        { id: 'emergency', href: '/admin/emergency', icon: 'emergency', built: true },
      ],
    }),
  ],
} as const

/** The nav item a path belongs to on a surface, or null. Used by the "not built yet" pages. */
export function navItemFor(surface: ShellSurface, path: string): { id: string; href: string; built: boolean } | null {
  for (const group of NAV[surface]) for (const item of group.items) if (item.href === path) return item
  return null
}

/**
 * The paths each surface's catch-all route may serve: the rail items not
 * built yet. The catch-all exports these with `dynamicParams = false`, so any
 * other path is refused with a real 404 before rendering starts. (A surface's
 * loading.tsx starts streaming first, after which notFound() can only answer
 * 200.)
 */
export function plannedRestParams(surface: ShellSurface): { rest: string[] }[] {
  const base = SURFACE_BASE[surface]
  return NAV[surface]
    .flatMap((group) => group.items as readonly { href: string; built: boolean }[])
    .filter((item) => !item.built && item.href.startsWith(`${base}/`))
    .map((item) => ({ rest: item.href.slice(base.length + 1).split('/') }))
}
