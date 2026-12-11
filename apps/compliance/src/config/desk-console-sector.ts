/**
 * The desk's client console for every sector (desk pass, 11 December 2026).
 *
 * The managed service desk opens a client's console under /desk/console with
 * the same screens as the compliance console (components/console/scope.ts).
 * Round 17 decided every /console page for a dealer and a provider officer
 * (config/console-sector.ts CONSOLE_ROUTES). This table does the same for
 * every /desk/console page, by the client's sector (ConsoleScope `sector`,
 * read from the client's organisation only once the desk gate has opened).
 *
 * The desk has no sector pages of its own: no dealer queue, customer file,
 * sale page or engagement file. So where the console sends a dealer or
 * provider officer to their own page, the desk either keeps its shared page,
 * read in the sector's nouns (components/console/sectorNouns.ts), because it
 * is the desk's only way to do the work (a party, a decision, a match call, a
 * report), or sends the desk officer to the client console's home, because
 * the page is the brokerage's (the party and decision lists, the new deal
 * wizard, reused identities, monitoring, the programme pages: 254, 268, 269).
 *
 * `src/config/desk-console-sector.test.ts` holds the table to the file tree,
 * so a new desk console page needs a decision.
 */
import type { ConsoleRoute, ConsoleSectorKind } from './console-sector'

const DESK_HOME = '/desk/console'

/** What a desk officer gets at a desk console page for a dealer or a provider client: the shared page, or the client console's home. */
export type DeskConsoleRouteDecision = 'shared' | typeof DESK_HOME

export interface DeskConsoleRouteEntry {
  dealer: DeskConsoleRouteDecision
  provider: DeskConsoleRouteDecision
  /** The console route it mirrors (CONSOLE_ROUTES), or null where the console has no such page. */
  console: ConsoleRoute | null
  /** Why, in a few words: APP_GUIDE "The desk's client console for every sector" repeats it. */
  why: string
}

/* The programme pages are worded and built for real estate (254), as on the console. */
const PROGRAMME = { dealer: DESK_HOME, provider: DESK_HOME, why: 'Real estate programme page; no sector programme yet (254)' } as const

export const DESK_CONSOLE_ROUTES = {
  '/desk/console': { dealer: 'shared', provider: 'shared', console: '/console', why: "The client console's home; its queue names each record in the sector's nouns" },
  '/desk/console/deals/new': { dealer: DESK_HOME, provider: DESK_HOME, console: null, why: 'The new deal wizard asks for a property deal; the desk starts no sale or engagement (268)' },
  '/desk/console/matches': { dealer: 'shared', provider: 'shared', console: '/console/matches', why: 'The one place a match call is recorded, for every sector' },
  '/desk/console/matches/[partyId]/[reference]': { dealer: 'shared', provider: 'shared', console: '/console/matches/[partyId]/[reference]', why: 'The one place a match call is recorded, for every sector' },
  '/desk/console/parties': { dealer: DESK_HOME, provider: DESK_HOME, console: '/console/parties', why: "The brokerage party list; the desk has no list of the sector's own (269)" },
  '/desk/console/parties/[id]': { dealer: 'shared', provider: 'shared', console: '/console/parties/[id]', why: "The desk's only page for a customer or client, read in the sector's nouns" },
  '/desk/console/decisions': { dealer: DESK_HOME, provider: DESK_HOME, console: '/console/decisions', why: 'Deals waiting for a decision; the home queue lists each sale or engagement waiting' },
  '/desk/console/decisions/[dealId]': { dealer: 'shared', provider: 'shared', console: '/console/decisions/[dealId]', why: "The desk's only page to decide on a sale or an engagement, read in the sector's nouns" },
  '/desk/console/reused': { dealer: DESK_HOME, provider: DESK_HOME, console: '/console/reused', why: 'Identities shared with a brokerage; not offered to other sectors' },
  '/desk/console/reports': { dealer: DESK_HOME, provider: DESK_HOME, console: '/console/reports', why: 'The home queue lists the reports, as the dealer queue and the provider files do' },
  '/desk/console/reports/[id]': { dealer: 'shared', provider: 'shared', console: '/console/reports/[id]', why: "The report draft; facts in the sector's nouns" },
  '/desk/console/monitoring': { dealer: DESK_HOME, provider: DESK_HOME, console: '/console/monitoring', why: 'Worded for deals and customers of a brokerage (254)' },
  '/desk/console/risk': { ...PROGRAMME, console: '/console/risk' },
  '/desk/console/risk/versions/[version]': { ...PROGRAMME, console: '/console/risk/versions/[version]' },
  '/desk/console/policies': { ...PROGRAMME, console: '/console/policies' },
  '/desk/console/policies/[topic]': { ...PROGRAMME, console: '/console/policies/[topic]' },
  '/desk/console/training': { ...PROGRAMME, console: '/console/training' },
  '/desk/console/training/[courseId]': { ...PROGRAMME, console: '/console/training/[courseId]' },
  '/desk/console/inspection': { ...PROGRAMME, console: '/console/inspection' },
  '/desk/console/inspection/[id]': { ...PROGRAMME, console: '/console/inspection/[id]' },
  '/desk/console/audit': { ...PROGRAMME, console: '/console/audit' },
} as const satisfies Record<string, DeskConsoleRouteEntry>

export type DeskConsoleRoute = keyof typeof DESK_CONSOLE_ROUTES

/** Where a desk officer is sent from a desk console page for a client of this kind, or null to stay on it. A brokerage client always stays. */
export function deskSectorRouteFor(route: DeskConsoleRoute, kind: ConsoleSectorKind): string | null {
  if (kind === 'brokerage') return null
  const decision: DeskConsoleRouteDecision = DESK_CONSOLE_ROUTES[route][kind]
  return decision === 'shared' ? null : decision
}

/**
 * The client console lists a desk officer stays on for a client of this kind:
 * every list for a brokerage, only those the table shares otherwise. A shared
 * page's back link to any other list goes to the client console's home
 * (ConsoleScope `home`), never to a brokerage list through a redirect.
 */
export function deskConsoleListsFor<L extends string>(kind: ConsoleSectorKind, lists: readonly L[]): readonly L[] {
  if (kind === 'brokerage') return lists
  return lists.filter((list) => {
    const route = `/desk/console/${list}`
    return route in DESK_CONSOLE_ROUTES && DESK_CONSOLE_ROUTES[route as DeskConsoleRoute][kind] === 'shared'
  })
}

/** The desk rail's client console items a desk officer keeps for a client of this kind (the rest lead to the home through a redirect). */
export function deskRailKeeps(href: string, kind: ConsoleSectorKind): boolean {
  if (kind === 'brokerage' || !(href in DESK_CONSOLE_ROUTES)) return true
  return DESK_CONSOLE_ROUTES[href as DeskConsoleRoute][kind] === 'shared'
}

