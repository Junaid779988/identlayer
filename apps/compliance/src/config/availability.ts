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
