/**
 * The console for every sector (sector pass, 10 December 2026).
 *
 * The compliance console is shared by real estate officers, dealer officers
 * (ae.dpms) and provider officers (ae.csp, ae.auditors). This file holds the
 * three things that differ by sector, each in one place:
 *
 *  - `consoleSectorFor`: which kind of console the organisation gets, read
 *    from its first sector pack and whether that sector's workspace is open
 *    to it (config/availability.ts), as `homePathFor` reads it.
 *  - `sectorColourOf`: the sector's colour token, read from the pack's own
 *    `colourToken` (packages/core/src/sectors, brief 6.1): lagoon for real
 *    estate, saffron for dealers, iris for corporate services, rose for
 *    auditors and accountants. Lagoon when the pack is unknown.
 *  - `CONSOLE_ROUTES`: every page under src/app/console and what a dealer or
 *    provider officer gets there: the shared page, read in the sector's own
 *    nouns, or their sector's own page. `src/config/console-sector.test.ts`
 *    holds the table to the file tree, so a new console page needs a decision.
 *
 * The rail itself is in config/nav.ts (`consoleRail`).
 */
import { getSectorPack, type SectorPackId } from '@identlayer/core'
import type { Sector } from '@identlayer/ui'
import { workspaceOpenFor } from './availability'

/** Which console an organisation gets: the brokerage's (real estate, and any sector whose workspace is not open to it), the dealer's, or the providers'. */
export type ConsoleSectorKind = 'brokerage' | 'dealer' | 'provider'

export interface ConsoleSector {
  kind: ConsoleSectorKind
  /** The organisation's first sector pack, or null when it has none. */
  packId: SectorPackId | null
  /** The sector's colour token, from the pack. */
  colour: Sector
}

const PACK_IDS: readonly SectorPackId[] = ['ae.real_estate', 'ae.dpms', 'ae.csp', 'ae.auditors']
const isPackId = (value: unknown): value is SectorPackId => typeof value === 'string' && (PACK_IDS as readonly string[]).includes(value)

/** The sector's colour token, from the pack's `colourToken`; lagoon (real estate) for an unknown or missing pack. */
export function sectorColourOf(packId: string | null | undefined): Sector {
  if (!isPackId(packId)) return 'lagoon'
  return getSectorPack(packId).colourToken
}

/** The console an organisation gets, from its first sector pack and its id (demo organisations only, while the sector workspaces are not open to customers). */
export function consoleSectorFor(packId: string | null | undefined, orgId: string): ConsoleSector {
  const id = isPackId(packId) ? packId : null
  const colour = sectorColourOf(id)
  if (id === 'ae.dpms' && workspaceOpenFor(id, orgId)) return { kind: 'dealer', packId: id, colour }
  if ((id === 'ae.csp' || id === 'ae.auditors') && workspaceOpenFor(id, orgId)) return { kind: 'provider', packId: id, colour }
  return { kind: 'brokerage', packId: id, colour }
}

/**
 * What an officer of each kind gets at a console page:
 *  - `shared`: the console's own page, read in the sector's nouns (the
 *    sector's `consoleWords` in messages/en/dealer.json, csp.json and
 *    auditors.json; console.json for real estate);
 *  - a path: their sector's own page, where they are sent instead. `[name]`
 *    in it is filled from the console address's own `[name]`.
 * A brokerage always gets the console's page.
 */
export type ConsoleRouteDecision = 'shared' | `/${string}`

export interface ConsoleRouteEntry {
  dealer: ConsoleRouteDecision
  provider: ConsoleRouteDecision
  /** Why, in a few words: APP_GUIDE "The console for every sector" repeats it. */
  why: string
}

const DEALER_HOME = '/dealer/officer'
const PROVIDER_HOME = '/provider/officer'
/* The programme pages (business risk assessment, policies, training, inspection pack, audit log) are worded and built for real estate (deals in the risk suggestions, deal files in the inspection pack, "Whole brokerage" in the audit log). Neither sector has its own yet: open question 254. */
const PROGRAMME = { dealer: DEALER_HOME, provider: PROVIDER_HOME, why: 'Real estate programme page; no sector programme yet (254)' } as const

export const CONSOLE_ROUTES = {
  '/console': { dealer: DEALER_HOME, provider: PROVIDER_HOME, why: 'The home is the brokerage queue of deals; each sector has its own officer queue' },
  '/console/queue': { dealer: DEALER_HOME, provider: PROVIDER_HOME, why: 'The brokerage queue; each sector has its own officer queue' },
  '/console/matches': { dealer: 'shared', provider: 'shared', why: 'The one place a match call is recorded, for every sector' },
  '/console/matches/[partyId]/[reference]': { dealer: 'shared', provider: 'shared', why: 'The one place a match call is recorded, for every sector' },
  '/console/parties': { dealer: '/dealer/officer/customers', provider: PROVIDER_HOME, why: 'The brokerage party list; each sector lists its own customers or clients' },
  '/console/parties/[id]': { dealer: '/dealer/officer/customers/[id]', provider: 'shared', why: "Dealers have a customer file; the provider officer's file opens this page for a client" },
  '/console/decisions': { dealer: DEALER_HOME, provider: PROVIDER_HOME, why: 'Deals waiting for a decision; each sector decides on its own files' },
  '/console/decisions/[dealId]': { dealer: '/dealer/officer/sales/[dealId]', provider: '/provider/officer/[dealId]', why: 'A sale or an engagement is kept as a deal row; each has its own officer page' },
  '/console/reused': { dealer: DEALER_HOME, provider: PROVIDER_HOME, why: 'Identities shared with a brokerage; not offered to other sectors' },
  '/console/reports': { dealer: DEALER_HOME, provider: PROVIDER_HOME, why: "The dealer queue lists its reports; the provider file lists each engagement's reports" },
  '/console/reports/[id]': { dealer: 'shared', provider: 'shared', why: "The report draft, opened from the provider officer's file; facts in the sector's nouns" },
  '/console/monitoring': { dealer: DEALER_HOME, provider: PROVIDER_HOME, why: 'Worded for deals and customers of a brokerage (254)' },
  '/console/risk': PROGRAMME,
  '/console/risk/versions/[version]': PROGRAMME,
  '/console/policies': PROGRAMME,
  '/console/policies/[topic]': PROGRAMME,
  '/console/training': PROGRAMME,
  '/console/training/[courseId]': PROGRAMME,
  '/console/inspection': PROGRAMME,
  '/console/inspection/[id]': PROGRAMME,
  '/console/audit': PROGRAMME,
  '/console/[...rest]': { dealer: 'shared', provider: 'shared', why: 'The framed "not found" page, with no record in it' },
} as const satisfies Record<string, ConsoleRouteEntry>

export type ConsoleRoute = keyof typeof CONSOLE_ROUTES

/**
 * Where an officer of this kind is sent from a console page, or null to stay
 * on it. `params` fills `[name]` in the target, each value percent-encoded.
 */
export function sectorRouteFor(route: ConsoleRoute, kind: ConsoleSectorKind, params: Readonly<Record<string, string>> = {}): string | null {
  if (kind === 'brokerage') return null
  const decision: ConsoleRouteDecision = CONSOLE_ROUTES[route][kind]
  if (decision === 'shared') return null
  return decision.replace(/\[([A-Za-z]+)\]/g, (_, name: string) => encodeURIComponent(params[name] ?? ''))
}

/** The officer home of each kind of console: the console's own for a brokerage, the sector's officer page otherwise. */
export function sectorHomeFor(kind: ConsoleSectorKind): string {
  return kind === 'dealer' ? DEALER_HOME : kind === 'provider' ? PROVIDER_HOME : '/console'
}

/**
 * The console lists an officer of this kind stays on (review of the sector
 * pass): every list for a brokerage, only those CONSOLE_ROUTES shares with the
 * sector otherwise. A shared page's back link to a list not kept here goes to
 * the officer's own home (ConsoleScope `home`), so it never names a brokerage
 * list ("Back to party review") or leads through a redirect.
 */
export function consoleListsFor<L extends string>(kind: ConsoleSectorKind, lists: readonly L[]): readonly L[] {
  if (kind === 'brokerage') return lists
  return lists.filter((list) => {
    const route = `/console/${list}`
    return route in CONSOLE_ROUTES && CONSOLE_ROUTES[route as ConsoleRoute][kind] === 'shared'
  })
}
