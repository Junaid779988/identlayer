/**
 * Where a back link may lead when the address says where the person came from
 * (dealer pass, 10 December 2026; sector pass). The match review page is opened
 * from the console's lists and record pages and from a dealer officer's
 * customer or supplier file; its back link returns there only when `from` is one of these paths,
 * matched whole. Nothing else is followed: no scheme, no host, no `//`, no
 * backslash, no query, no fragment, no dot segment, no percent escape. The
 * same allowlist approach as core EMAIL_LINK_PATHS, with the same record id
 * segment (letters, digits, `_` and `-`, up to 128). Anything outside the list
 * is ignored and the back link goes to the list as before, so the parameter
 * can never send a person to another site or another surface.
 */
import { CONSOLE_ROUTES, type ConsoleRoute, type ConsoleSectorKind } from './console-sector'
import { DESK_CONSOLE_ROUTES, type DeskConsoleRoute } from './desk-console-sector'

export type MatchReturnKind = 'dealerCustomer' | 'dealerSupplier' | 'home' | 'queue' | 'party' | 'decision' | 'monitoring' | 'deskQueue'

/** The two console bases (ConsoleScope `base`): the console and the desk's client console. */
export type MatchReturnBase = '/console' | '/desk/console'

const ID = '[A-Za-z0-9_-]{1,128}'

/*
 * Sector pass: every console page that links to a match review passes its own
 * path, so the review returns to it: the console home and queue (a match in
 * the queue), a party page (its screening matches, its provider matches, a
 * risk reason), a deal's decision page (a risk reason) and monitoring. Each
 * is held to the base the review is on, so a review on the desk never leads
 * back into the console and the other way round.
 */
const CONSOLE_RETURN_PATHS: readonly { kind: MatchReturnKind; path: string; route: ConsoleRoute }[] = [
  { kind: 'home', path: '', route: '/console' },
  { kind: 'queue', path: '/queue', route: '/console/queue' },
  { kind: 'monitoring', path: '/monitoring', route: '/console/monitoring' },
  { kind: 'party', path: `/parties/${ID}`, route: '/console/parties/[id]' },
  { kind: 'decision', path: `/decisions/${ID}`, route: '/console/decisions/[dealId]' },
]

/* On the console, a page is followed only when the officer's sector stays on it (CONSOLE_ROUTES `shared`): a dealer or provider officer is sent from the others to their own pages, so a back link there would name a brokerage thing ("Back to the deal") and lead through a redirect (review of the sector pass). The desk's client console is the desk's own surface and follows every page on the list. */
const staysOn = (route: ConsoleRoute, sector: ConsoleSectorKind): boolean => sector === 'brokerage' || CONSOLE_ROUTES[route][sector] === 'shared'

/* On the desk's client console (desk pass, 11 December 2026), a page is followed only when the desk has it (the console's queue has no desk page) and, for a dealer or provider client, when DESK_CONSOLE_ROUTES keeps it (monitoring sends the desk officer home). */
const deskStaysOn = (route: ConsoleRoute, sector: ConsoleSectorKind): boolean => {
  const desk = route.replace(/^\/console/, '/desk/console')
  if (!(desk in DESK_CONSOLE_ROUTES)) return false
  return sector === 'brokerage' || DESK_CONSOLE_ROUTES[desk as DeskConsoleRoute][sector] === 'shared'
}

/* The desk's cross-client queue (desk pass): it opens a match review through openDeskClientAction, whose path core safeDeskConsolePath also checks. Followed on the desk's client console only. */
const DESK_QUEUE = '/desk/queue'

const DEALER_RETURN_PATHS: readonly { kind: MatchReturnKind; path: RegExp }[] = [
  /* The dealer officer's customer file (components/dealer/parts.tsx officerCustomerHref). */
  { kind: 'dealerCustomer', path: new RegExp(`^/dealer/officer/customers/${ID}$`) },
  /* The dealer officer's supplier file (supplierHref). */
  { kind: 'dealerSupplier', path: new RegExp(`^/dealer/officer/suppliers/${ID}$`) },
]

const consolePath = (base: MatchReturnBase, path: string): RegExp => new RegExp(`^${base.replace(/\//g, '\\/')}${path}$`)

/**
 * The page a match review returns to, or null when `from` is missing,
 * repeated or not on the list. `where.base` is the review's own base: only a
 * console page under it is followed. A dealer officer's file is followed only
 * on the console and only when `where.dealer` (a dealer organisation, review
 * of the dealer pass); for a dealer it is the only path followed there. Without `where`, every path on the list is read, for
 * building a link (withMatchReturn).
 */
export function matchReturnOf(from: string | readonly string[] | undefined | null, where?: { base: MatchReturnBase; sector: ConsoleSectorKind }): { kind: MatchReturnKind; href: string } | null {
  if (typeof from !== 'string' || from.length > 200) return null
  const bases: readonly MatchReturnBase[] = where === undefined ? ['/console', '/desk/console'] : [where.base]
  for (const base of bases) {
    const hit = CONSOLE_RETURN_PATHS.find((entry) => consolePath(base, entry.path).test(from) && (where === undefined || (base === '/console' ? staysOn(entry.route, where.sector) : deskStaysOn(entry.route, where.sector))))
    if (hit !== undefined) return { kind: hit.kind, href: from }
  }
  if (from === DESK_QUEUE) return where === undefined || where.base === '/desk/console' ? { kind: 'deskQueue', href: from } : null
  if (where !== undefined && (where.base !== '/console' || where.sector !== 'dealer')) return null
  const dealer = DEALER_RETURN_PATHS.find((entry) => entry.path.test(from))
  return dealer === undefined ? null : { kind: dealer.kind, href: from }
}

/** A match review's address with the page it was opened from, for the back link. `returnPath` must be on the list; anything else is left off. */
export function withMatchReturn(reviewHref: string, returnPath: string): string {
  return matchReturnOf(returnPath) === null ? reviewHref : `${reviewHref}?from=${encodeURIComponent(returnPath)}`
}
