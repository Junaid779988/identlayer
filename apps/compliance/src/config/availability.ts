/**
 * What a firm can use today, by kind of business. One place, so the
 * marketing site, sign-up and the tests agree.
 *
 * This is about screens, not rules. A sector pack can be complete in
 * packages/core (its rules written, each citing its source) long before a
 * firm can work in it, so a pack's `status` never decides what the site
 * calls open. Turn an entry to `open` when its workspace ships.
 *
 * - `open`: the workspace is built and a firm can sign up for it.
 * - `coming_next`: the rules exist in the engine; the screens do not.
 */
import type { SectorPackId } from '@identlayer/core'

export type Availability = 'open' | 'coming_next'

export const AVAILABILITY = {
  'ae.real_estate': 'open',
  'ae.dpms': 'coming_next',
  'ae.csp': 'coming_next',
  'ae.auditors': 'coming_next',
} as const satisfies Record<SectorPackId, Availability>

/** The kinds of business that come next, in the order the site lists them, with the anchor each has on /coming-next. */
export const COMING_NEXT = [
  { id: 'ae.dpms', anchor: 'precious-metals-and-stones', key: 'dpms' },
  { id: 'ae.csp', anchor: 'corporate-service-providers', key: 'csp' },
  { id: 'ae.auditors', anchor: 'auditors-and-accountants', key: 'auditors' },
] as const satisfies readonly { id: SectorPackId; anchor: string; key: string }[]

export type ComingNextKey = (typeof COMING_NEXT)[number]['key']

export const isOpen = (id: SectorPackId) => AVAILABILITY[id] === 'open'

/**
 * Sector workspaces built before their sector opens. A demo organisation, and
 * the tests, can work in them; nobody can sign up for them, and the site keeps
 * calling the sector coming next from AVAILABILITY above. Move an entry to
 * `open` there, and out of here, when the sector opens to customers.
 */
export const DEMO_ONLY_WORKSPACES = ['ae.dpms', 'ae.csp', 'ae.auditors'] as const satisfies readonly SectorPackId[]

/** A demo organisation: one the seed made. Its id starts `org-demo-`. Sign-up never makes one. */
export const isDemoOrganisation = (orgId: string): boolean => orgId.startsWith('org-demo-')

/** Whether an organisation may work in a sector's workspace: open to everyone, or built and this is a demo organisation. */
export function workspaceOpenFor(id: SectorPackId, orgId: string): boolean {
  if (isOpen(id)) return true
  return (DEMO_ONLY_WORKSPACES as readonly SectorPackId[]).includes(id) && isDemoOrganisation(orgId)
}

