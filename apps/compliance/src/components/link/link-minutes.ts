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
 *    `promise` recorded here, and that its welcome screen says it; and, since
 *    the copy pass (11 December 2026), that the person's part prints the
 *    recorded `person` tenth exactly and the total prints within
 *    WAIT_TOLERANCE_MINUTES of the recorded `modelled` tenth
 *    (heldToRecord in e2e/link-time.ts; LINK_TIME_RECORD=1 walks without
 *    holding, to re-record);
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

/**
 * Who opens a link: a person as customer, a company, a trust (a legal arrangement), a person a company named as
 * an owner, or a person a trust named (a trustee, settlor, beneficiary or protector; copy pass, 11 December 2026).
 */
export type TimedLinkParty = 'individual' | 'company' | 'trust' | 'owner' | 'trustParty'

export interface ModelledLink<Promise extends number | null = number> {
  /** Our model's total in minutes, to one decimal, from the timed walk on `measured`. */
  modelled: number
  /**
   * Copy pass (11 December 2026): the part of `modelled` that is the person (reading, typing, tapping, choosing a
   * file, the identity step, passing links on), to one decimal, without the real waits on the throttled
   * connection. The same on every walk of an unchanged flow and copy, so each timed walk asserts it to the tenth;
   * the waits vary by run, so the walk's total is held to `modelled` within WAIT_TOLERANCE_MINUTES.
   */
  person: number
  /** What the welcome screen says, in whole minutes: `modelled` rounded up. Null where the welcome line gives no number. */
  promise: Promise
  /** The day the timed walk gave `modelled`. */
  measured: string
}

/**
 * Copy pass (11 December 2026): how far a walk's total may print from the recorded `modelled` tenth, in minutes.
 * The waits on the throttled connection are real time and moved by up to this much between runs of the same walk
 * on the same build; the person's part (`person`) is held exactly.
 */
export const WAIT_TOLERANCE_MINUTES = 0.2

/** Every link, every sector. Update from the timed walks' printed models when a link's flow or copy changes. */
export const MODELLED_LINK_MINUTES: Record<SectorPackId, Record<TimedLinkParty, ModelledLink>> = {
  'ae.real_estate': {
    individual: { modelled: 8.7, person: 8.6, promise: 9, measured: '2026-12-11' },
    company: { modelled: 13.5, person: 13.3, promise: 14, measured: '2026-12-11' },
    trust: { modelled: 14.4, person: 14.2, promise: 15, measured: '2026-12-11' },
    owner: { modelled: 5.2, person: 5.1, promise: 6, measured: '2026-12-11' },
    trustParty: { modelled: 5.2, person: 5.1, promise: 6, measured: '2026-12-11' },
  },
  'ae.dpms': {
    individual: { modelled: 8.6, person: 8.5, promise: 9, measured: '2026-12-11' },
    company: { modelled: 13.4, person: 13.3, promise: 14, measured: '2026-12-11' },
    trust: { modelled: 14.4, person: 14.2, promise: 15, measured: '2026-12-11' },
    owner: { modelled: 5.3, person: 5.2, promise: 6, measured: '2026-12-11' },
    trustParty: { modelled: 5.3, person: 5.2, promise: 6, measured: '2026-12-11' },
  },
  'ae.csp': {
    individual: { modelled: 8.5, person: 8.4, promise: 9, measured: '2026-12-11' },
    company: { modelled: 13.3, person: 13.1, promise: 14, measured: '2026-12-11' },
    trust: { modelled: 14.2, person: 14.0, promise: 15, measured: '2026-12-11' },
    owner: { modelled: 5.2, person: 5.1, promise: 6, measured: '2026-12-11' },
    trustParty: { modelled: 5.2, person: 5.1, promise: 6, measured: '2026-12-11' },
  },
  'ae.auditors': {
    individual: { modelled: 8.5, person: 8.4, promise: 9, measured: '2026-12-11' },
    company: { modelled: 13.3, person: 13.2, promise: 14, measured: '2026-12-11' },
    trust: { modelled: 14.3, person: 14.1, promise: 15, measured: '2026-12-11' },
    owner: { modelled: 5.2, person: 5.1, promise: 6, measured: '2026-12-11' },
    trustParty: { modelled: 5.2, person: 5.1, promise: 6, measured: '2026-12-11' },
  },
}

/** Links walked in real estate only (copy pass, 11 December 2026). */
export type RealEstateTimedLink = 'seller' | 'ownerCompany' | 'ownerTrust'

/**
 * Copy pass (11 December 2026): the links walked in real estate only, in e2e/buyer-time.spec.ts.
 *  - `seller`: a seller is the other side of a real estate deal, so no other sector has one. Its welcome line is
 *    the person's ("about 9 minutes"), held to this record by the walk.
 *  - `ownerCompany`, `ownerTrust`: a company or trust recorded as an owner and given a link of its own
 *    (issuePartyLink takes any party). Its welcome line gives no number (welcomeTimeKey), so `promise` is null.
 *    The other three sectors are walked too, in MODELLED_OWNER_ENTITY_LINKS below; the line still waits on
 *    question 387 before it carries a number.
 */
export const MODELLED_REAL_ESTATE_ONLY: { seller: ModelledLink; ownerCompany: ModelledLink<null>; ownerTrust: ModelledLink<null> } = {
  seller: { modelled: 8.5, person: 8.4, promise: 9, measured: '2026-12-11' },
  ownerCompany: { modelled: 9.6, person: 9.5, promise: null, measured: '2026-12-11' },
  ownerTrust: { modelled: 10.6, person: 10.5, promise: null, measured: '2026-12-11' },
}

/**
 * Leftovers pass (11 December 2026): a company or trust recorded as an owner and given a link of its own, walked in
 * the other three sectors too (e2e/sector-time.spec.ts), by the same model and walk as in real estate: confirm the
 * company or trust, name its own two owners or two people (each passed their own link) and send, with no money
 * step. Its welcome line still gives no number in any sector (question 387 waits on the owner), so `promise` is
 * null; these are the minutes the walks record. Figures from LINK_TIME_RECORD=1 walks on this day's build.
 */
export const MODELLED_OWNER_ENTITY_LINKS: Record<Exclude<SectorPackId, 'ae.real_estate'>, { ownerCompany: ModelledLink<null>; ownerTrust: ModelledLink<null> }> = {
  'ae.dpms': {
    ownerCompany: { modelled: 9.8, person: 9.6, promise: null, measured: '2026-12-11' },
    ownerTrust: { modelled: 10.9, person: 10.7, promise: null, measured: '2026-12-11' },
  },
  'ae.csp': {
    ownerCompany: { modelled: 9.7, person: 9.5, promise: null, measured: '2026-12-11' },
    ownerTrust: { modelled: 10.8, person: 10.7, promise: null, measured: '2026-12-11' },
  },
  'ae.auditors': {
    ownerCompany: { modelled: 9.7, person: 9.6, promise: null, measured: '2026-12-11' },
    ownerTrust: { modelled: 10.8, person: 10.7, promise: null, measured: '2026-12-11' },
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
