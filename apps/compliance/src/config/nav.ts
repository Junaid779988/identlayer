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
import type { ConsoleSectorKind } from './console-sector'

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
        { id: 'api', href: '/app/settings/api', icon: 'settings', built: true },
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
        /* M10: identities received through a share. The page says so when the reusableIdentity flag is off. */
        { id: 'reused', href: '/console/reused', icon: 'approvals', built: true },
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
        { id: 'risk', href: '/console/risk', icon: 'risk', built: true },
        { id: 'policies', href: '/console/policies', icon: 'policies', built: true },
        { id: 'training', href: '/console/training', icon: 'training', built: true },
      ],
    }),
    section({
      id: 'sectionRecords',
      labelled: true,
      items: [
        { id: 'inspection', href: '/console/inspection', icon: 'inspection', built: true },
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
        { id: 'console', href: '/desk/console', icon: 'console', built: true },
      ],
    }),
    /* The client in hand's console (M9): the same screens as /console, for the client in the session. */
    section({
      id: 'sectionClient',
      labelled: true,
      items: [
        { id: 'matches', href: '/desk/console/matches', icon: 'matches', built: true },
        { id: 'parties', href: '/desk/console/parties', icon: 'parties', built: true },
        { id: 'decisions', href: '/desk/console/decisions', icon: 'decisions', built: true },
        { id: 'reports', href: '/desk/console/reports', icon: 'reports', built: true },
        { id: 'reused', href: '/desk/console/reused', icon: 'approvals', built: true },
        { id: 'monitoring', href: '/desk/console/monitoring', icon: 'monitoring', built: true },
        { id: 'risk', href: '/desk/console/risk', icon: 'risk', built: true },
        { id: 'policies', href: '/desk/console/policies', icon: 'policies', built: true },
        { id: 'training', href: '/desk/console/training', icon: 'training', built: true },
        { id: 'inspection', href: '/desk/console/inspection', icon: 'inspection', built: true },
        { id: 'audit', href: '/desk/console/audit', icon: 'audit', built: true },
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
        { id: 'billingEvents', href: '/admin/billing-events', icon: 'plans', built: true },
        { id: 'desks', href: '/admin/desks', icon: 'clients', built: true },
        { id: 'developers', href: '/admin/developers', icon: 'approvals', built: true },
      ],
    }),
    section({
      id: 'sectionPlatform',
      labelled: true,
      items: [
        { id: 'packs', href: '/admin/packs', icon: 'packs', built: true },
        { id: 'lists', href: '/admin/lists', icon: 'lists', built: true },
        { id: 'emergency', href: '/admin/emergency', icon: 'emergency', built: true },
        { id: 'operator', href: '/admin/operator', icon: 'queue', built: true },
        /* Shares leftovers pass (11 December 2026): stored officer approval documents no approval names, read-only (question 369). */
        { id: 'unclaimed', href: '/admin/unclaimed-documents', icon: 'approvals', built: true },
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
 * The dealer workspace (M12, ae.dpms). Not a surface of its own: sales pages
 * sit behind the workspace gate and officer pages behind the console gate, so
 * sales staff cannot open officer routes. Kept out of NAV so the real estate
 * rails and their tests stay as they are. Labels live in dealer.json under
 * `nav.<id>`. Reachable only where config/availability.ts opens the workspace.
 */
export const DEALER_NAV = {
  sales: [
    section({
      id: 'sectionDealer',
      labelled: true,
      sector: 'saffron',
      items: [
        { id: 'home', href: '/dealer', icon: 'deals', built: true },
        { id: 'customers', href: '/dealer/customers', icon: 'parties', built: true },
      ],
    }),
    section({ id: 'sectionOrganisation', labelled: true, items: [{ id: 'console', href: '/dealer/officer', icon: 'console', built: true, requires: 'console' }] }),
  ],
  officer: [
    section({
      id: 'sectionOfficer',
      labelled: true,
      sector: 'saffron',
      items: [
        { id: 'queue', href: '/dealer/officer', icon: 'queue', built: true },
        { id: 'officerCustomers', href: '/dealer/officer/customers', icon: 'parties', built: true },
        { id: 'suppliers', href: '/dealer/officer/suppliers', icon: 'files', built: true },
        /* Matches pass: the console's match list and review page, the only place a match call is recorded. An open match blocks proceed. */
        { id: 'matchReview', href: '/console/matches', icon: 'matches', built: true, requires: 'console' },
      ],
    }),
    section({ id: 'sectionOrganisation', labelled: true, items: [{ id: 'salesDesk', href: '/dealer', icon: 'workspace', built: true, requires: 'workspace' }] }),
  ],
} as const

/**
 * The engagement workspace (M13, ae.csp and ae.auditors): one rail for both
 * sectors, coloured by the organisation's pack when it is drawn. Staff pages
 * sit behind the workspace gate and the officer's pages behind the console
 * gate. Labels live in csp.json and auditors.json under `nav.<id>`, with the
 * same keys. Reachable only where config/availability.ts opens the workspace.
 */
export const ENGAGEMENT_NAV = [
  section({
    id: 'sectionEngagements',
    labelled: true,
    items: [
      { id: 'engagements', href: '/provider', icon: 'deals', built: true },
      { id: 'openEngagement', href: '/provider/engagements/new', icon: 'files', built: true },
    ],
  }),
  section({
    id: 'sectionOfficer',
    labelled: true,
    items: [
      { id: 'officerFiles', href: '/provider/officer', icon: 'queue', built: true, requires: 'console' },
      /* Sector pass: the console's match list, the one place a match call is recorded. The console home is the brokerage's and sends a provider officer back here. */
      { id: 'matchReview', href: '/console/matches', icon: 'matches', built: true, requires: 'console' },
    ],
  }),
] as const

/**
 * The console's rail for the organisation in hand (dealer pass; sector pass,
 * 10 December 2026). One source for every sector: the console's rail follows
 * the organisation's sector pack (config/console-sector.ts consoleSectorFor).
 * A dealer officer (ae.dpms) gets the dealer officer rail, a provider officer
 * (ae.csp, ae.auditors) the engagement rail, the same ones as on
 * /dealer/officer and /provider/officer, so nothing on it leads to a
 * brokerage page. A brokerage keeps the console rail. Labels:
 * `console.nav.<id>`, `dealer.nav.<id>`, `csp.nav.<id>` or `auditors.nav.<id>`.
 */
export type ConsoleRailKind = ConsoleSectorKind

export const CONSOLE_RAILS = {
  brokerage: NAV.console,
  dealer: DEALER_NAV.officer,
  provider: ENGAGEMENT_NAV,
} as const satisfies Record<ConsoleRailKind, unknown>

export function consoleRail<K extends ConsoleRailKind>(kind: K): (typeof CONSOLE_RAILS)[K] {
  return CONSOLE_RAILS[kind]
}

const railHrefs = (rail: readonly { items: readonly { href: string }[] }[]): string[] => rail.flatMap((group) => group.items.map((item) => item.href))

/**
 * Every rail link that belongs to the brokerage only: the brokerage workspace
 * and console items that are on no other sector's console rail. None of them
 * may be drawn for a dealer or provider officer (console-sector.test.ts,
 * dealer-shell.test.ts, e2e/dealer-parity.spec.ts, e2e/sector-officers.spec.ts).
 */
export const BROKERAGE_ONLY_HREFS: readonly string[] = (() => {
  const elsewhere = new Set<string>([...railHrefs(CONSOLE_RAILS.dealer), ...railHrefs(CONSOLE_RAILS.provider)])
  const brokerage = [...railHrefs(NAV.workspace), ...railHrefs(NAV.console)]
  return [...new Set(brokerage.filter((href) => !elsewhere.has(href)))]
})()
