/**
 * How long each link takes, by our model, and what each welcome screen says
 * (sector link timing, 11 December 2026).
 *
 * The figures come from the timed walks in e2e/buyer-time.spec.ts (real
 * estate) and e2e/sector-time.spec.ts (the other sectors), which walk each
 * link at 390 px over our model of slow 4G with our model of a careful
 * first-time reader (e2e/link-time.ts). They are our model, not a
 * measurement of real people, and the identity step counts what the identity
 * screen promises, since the Sumsub WebSDK has never run here (open
 * questions 148 and 191).
 *
 * Two checks hold copy and model together:
 *  - each timed walk asserts its own total, rounded up to the minute, is the
 *    `promise` recorded here, and that its welcome screen says it;
 *  - welcome-minutes.test.tsx (in the default `pnpm check`) draws every
 *    welcome screen for every sector and party and asserts the minutes it
 *    says are the `promise` recorded here, and that each `promise` is its
 *    `modelled` figure rounded up.
 * So a copy change that drifts from the model fails the default checks, and a
 * flow change that drifts from the record fails the timed walks.
 *
 * This file is imported by the e2e specs as well as the unit test: no `@/`
 * imports, types only from packages.
 */
import type { SectorPackId } from '@identlayer/core'

/** Who opens a link: a person as customer, a company, a trust (a legal arrangement), or an owner a company or trust named. */
export type TimedLinkParty = 'individual' | 'company' | 'trust' | 'owner'

export interface ModelledLink {
  /** Our model's total in minutes, to one decimal, from the timed walk on `measured`. */
  modelled: number
  /** What the welcome screen says, in whole minutes: `modelled` rounded up. */
  promise: number
  /** The day the timed walk gave `modelled`. */
  measured: string
}

/** Every link, every sector. Update from the timed walks' printed models when a link's flow or copy changes. */
export const MODELLED_LINK_MINUTES: Record<SectorPackId, Record<TimedLinkParty, ModelledLink>> = {
  'ae.real_estate': {
    individual: { modelled: 8.8, promise: 9, measured: '2026-12-11' },
    company: { modelled: 13.5, promise: 14, measured: '2026-12-11' },
    trust: { modelled: 13.4, promise: 14, measured: '2026-12-11' },
    owner: { modelled: 5.2, promise: 6, measured: '2026-12-11' },
  },
  'ae.dpms': {
    individual: { modelled: 8.7, promise: 9, measured: '2026-12-11' },
    company: { modelled: 13.5, promise: 14, measured: '2026-12-11' },
    trust: { modelled: 13.4, promise: 14, measured: '2026-12-11' },
    owner: { modelled: 5.3, promise: 6, measured: '2026-12-11' },
  },
  'ae.csp': {
    individual: { modelled: 8.6, promise: 9, measured: '2026-12-11' },
    company: { modelled: 13.3, promise: 14, measured: '2026-12-11' },
    trust: { modelled: 13.2, promise: 14, measured: '2026-12-11' },
    owner: { modelled: 5.2, promise: 6, measured: '2026-12-11' },
  },
  'ae.auditors': {
    individual: { modelled: 8.6, promise: 9, measured: '2026-12-11' },
    company: { modelled: 13.4, promise: 14, measured: '2026-12-11' },
    trust: { modelled: 13.3, promise: 14, measured: '2026-12-11' },
    owner: { modelled: 5.2, promise: 6, measured: '2026-12-11' },
  },
}

/**
 * The welcome screen's time line for a link holder: an owner's, a person's, or a company's or trust's. WelcomeScreen reads this.
 *
 * A company or trust recorded as an owner can be given a link of its own by an
 * officer (issuePartyLink takes any party). Its flow has the owners step and no
 * walk times it, so it gets a line with no number (timing review, 11 December
 * 2026; welcome-minutes.test.tsx).
 */
export function welcomeTimeKey(
  role: 'customer' | 'seller' | 'owner',
  kind: 'individual' | 'company' | 'legal_arrangement',
): 'time' | 'timeCompany' | 'timeTrust' | 'timeOwner' | 'timeOwnerCompany' | 'timeOwnerTrust' {
  if (role === 'owner') return kind === 'individual' ? 'timeOwner' : kind === 'company' ? 'timeOwnerCompany' : 'timeOwnerTrust'
  if (kind === 'individual') return 'time'
  return kind === 'company' ? 'timeCompany' : 'timeTrust'
}
