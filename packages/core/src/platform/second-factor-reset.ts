/**
 * Resetting a lost second factor (an authenticator app), as pure rules over
 * the organisation's event chain.
 *
 * The path, and why no one person can take it alone:
 *
 *   1. The person who lost their app asks for a reset. They can only ask from
 *      a session they signed in to themselves (with their password), and only
 *      for themselves: the request's actor is them, its subject their own
 *      membership.
 *   2. An owner of the same organisation who is not that person, in a session
 *      that has passed its own second factor, approves it while it waits.
 *   3. Only then is the person's authenticator app removed, and they set up a
 *      new one the next time they sign in.
 *
 * So a reset needs the person's password and a second person's approval with
 * their own second factor. Each step is an event in the append-only chain.
 * The person who asks cannot approve, an owner cannot reset someone who did
 * not ask, and an old request does not stay open: it lapses after
 * RESET_REQUEST_HOURS, a setting of ours, not a rule of any supervisor.
 */
import type { EventInput } from './events'
import type { Role } from './roles'

export const SECOND_FACTOR_RESET_EVENT = {
  requested: 'second_factor.reset_requested',
  approved: 'second_factor.reset_approved',
  done: 'second_factor.reset_done',
} as const

/** Events of a reset hang on the membership of the person whose app is reset. */
export const SECOND_FACTOR_RESET_SUBJECT = 'membership'

/** How long a request waits for an owner. Our own setting. */
export const RESET_REQUEST_HOURS = 24

/** The roles whose approval resets someone else's second factor. */
export const RESET_APPROVER_ROLES: readonly Role[] = ['owner']

export type ResetStatus = 'waiting' | 'approved' | 'done' | 'lapsed'

export interface ResetRequest {
  membershipId: string
  /** The person who asked, as the event's actor. */
  userId: string
  requestedAt: string
  status: ResetStatus
  /** The owner who approved, once one has. */
  approvedBy: string | null
}

type ResetEvent = Pick<EventInput, 'subjectType' | 'subjectId' | 'kind' | 'actor' | 'at'> & { seq?: number }

function isResetEvent(event: ResetEvent): boolean {
  return event.subjectType === SECOND_FACTOR_RESET_SUBJECT && Object.values(SECOND_FACTOR_RESET_EVENT).includes(event.kind as never)
}

function hoursBetween(from: string, to: Date): number {
  return (to.getTime() - new Date(from).getTime()) / 3_600_000
}

/**
 * The latest reset request of each membership, read from the chain in order.
 * A new request starts over; an approval or a done step counts only for the
 * request it follows.
 */
export function secondFactorResets(events: readonly ResetEvent[], now: Date): ResetRequest[] {
  const ordered = events.filter(isResetEvent).map((event, index) => ({ event, index }))
  ordered.sort((a, b) => (a.event.seq ?? a.index) - (b.event.seq ?? b.index) || a.index - b.index)
  const latest = new Map<string, ResetRequest>()
  for (const { event } of ordered) {
    const current = latest.get(event.subjectId)
    if (event.kind === SECOND_FACTOR_RESET_EVENT.requested) {
      if (current !== undefined && current.status === 'approved') continue
      latest.set(event.subjectId, { membershipId: event.subjectId, userId: event.actor, requestedAt: event.at, status: 'waiting', approvedBy: null })
    } else if (current !== undefined && event.actor !== current.userId) {
      if (event.kind === SECOND_FACTOR_RESET_EVENT.approved && current.status === 'waiting') latest.set(event.subjectId, { ...current, status: 'approved', approvedBy: event.actor })
      if (event.kind === SECOND_FACTOR_RESET_EVENT.done && current.status === 'approved' && current.approvedBy === event.actor) latest.set(event.subjectId, { ...current, status: 'done' })
    }
  }
  return [...latest.values()].map((request) =>
    request.status === 'waiting' && hoursBetween(request.requestedAt, now) > RESET_REQUEST_HOURS ? { ...request, status: 'lapsed' as const } : request,
  )
}

export type ResetRefusal = 'own_request' | 'not_owner' | 'needs_second_factor' | 'not_waiting'

/**
 * Whether this person may approve this request now. An approval that was
 * recorded but whose reset did not finish may be finished by the same owner.
 */
export function mayApproveReset(
  approver: { userId: string; role: Role; orgId: string; aal: 'aal1' | 'aal2' },
  request: ResetRequest & { orgId: string },
): { ok: true; resume: boolean } | { ok: false; reason: ResetRefusal } {
  if (approver.userId === request.userId) return { ok: false, reason: 'own_request' }
  if (approver.orgId !== request.orgId || !RESET_APPROVER_ROLES.includes(approver.role)) return { ok: false, reason: 'not_owner' }
  if (approver.aal !== 'aal2') return { ok: false, reason: 'needs_second_factor' }
  if (request.status === 'waiting') return { ok: true, resume: false }
  if (request.status === 'approved' && request.approvedBy === approver.userId) return { ok: true, resume: true }
  return { ok: false, reason: 'not_waiting' }
}

/** Whether a new request may be made: none waits already, and none is half done. */
export function mayRequestReset(existing: ResetRequest | undefined): boolean {
  return existing === undefined || existing.status === 'done' || existing.status === 'lapsed'
}
