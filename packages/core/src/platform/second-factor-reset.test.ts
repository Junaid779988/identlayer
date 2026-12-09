import { describe, expect, it } from 'vitest'
import { mayApproveReset, mayRequestReset, RESET_REQUEST_HOURS, SECOND_FACTOR_RESET_EVENT as E, secondFactorResets } from './second-factor-reset'

const ORG = 'org-demo-reset'
const OFFICER = 'user-demo-reset-officer'
const OWNER = 'user-demo-reset-owner'
const OTHER_OWNER = 'user-demo-reset-owner-2'
const MEMBERSHIP = 'membership-demo-officer'
const NOW = new Date('2026-12-09T10:00:00.000Z')

let seq = 0
const event = (kind: string, actor: string, at = '2026-12-09T09:00:00.000Z', subjectId = MEMBERSHIP) => ({ subjectType: 'membership', subjectId, kind, actor, at, seq: ++seq })

describe('second factor resets', () => {
  it('reads a request as waiting, then approved by the owner, then done', () => {
    const requested = [event(E.requested, OFFICER)]
    expect(secondFactorResets(requested, NOW)).toEqual([{ membershipId: MEMBERSHIP, userId: OFFICER, requestedAt: '2026-12-09T09:00:00.000Z', status: 'waiting', approvedBy: null }])
    const approved = [...requested, event(E.approved, OWNER)]
    expect(secondFactorResets(approved, NOW)[0]).toMatchObject({ status: 'approved', approvedBy: OWNER })
    expect(secondFactorResets([...approved, event(E.done, OWNER)], NOW)[0]).toMatchObject({ status: 'done' })
  })

  it('never counts the person who asked as the one who approved, nor a done step by someone else', () => {
    expect(secondFactorResets([event(E.requested, OFFICER), event(E.approved, OFFICER), event(E.done, OFFICER)], NOW)[0]?.status).toBe('waiting')
    expect(secondFactorResets([event(E.requested, OFFICER), event(E.approved, OWNER), event(E.done, OTHER_OWNER)], NOW)[0]?.status).toBe('approved')
    expect(secondFactorResets([event(E.approved, OWNER), event(E.done, OWNER)], NOW)).toEqual([])
  })

  it('lets a request lapse after the waiting time, and a new request start over', () => {
    const old = new Date(NOW.getTime() - (RESET_REQUEST_HOURS + 1) * 3_600_000).toISOString()
    expect(secondFactorResets([event(E.requested, OFFICER, old)], NOW)[0]?.status).toBe('lapsed')
    expect(secondFactorResets([event(E.requested, OFFICER, old), event(E.approved, OWNER, old)], NOW)[0]?.status).toBe('approved')
    expect(secondFactorResets([event(E.requested, OFFICER, old), event(E.requested, OFFICER)], NOW)[0]?.status).toBe('waiting')
    expect(secondFactorResets([event(E.requested, OFFICER), event(E.approved, OWNER), event(E.done, OWNER), event(E.requested, OFFICER)], NOW)[0]?.status).toBe('waiting')
  })

  it('reads the chain in order, whatever order the rows come in', () => {
    const first = event(E.requested, OFFICER)
    const second = event(E.approved, OWNER)
    expect(secondFactorResets([second, first], NOW)[0]?.status).toBe('approved')
  })

  it('lets only another owner of the organisation, past their own second factor, approve', () => {
    const waiting = { ...secondFactorResets([event(E.requested, OFFICER)], NOW)[0]!, orgId: ORG }
    expect(mayApproveReset({ userId: OWNER, role: 'owner', orgId: ORG, aal: 'aal2' }, waiting)).toEqual({ ok: true, resume: false })
    expect(mayApproveReset({ userId: OFFICER, role: 'owner', orgId: ORG, aal: 'aal2' }, waiting)).toEqual({ ok: false, reason: 'own_request' })
    expect(mayApproveReset({ userId: OWNER, role: 'owner', orgId: ORG, aal: 'aal1' }, waiting)).toEqual({ ok: false, reason: 'needs_second_factor' })
    for (const role of ['admin', 'officer', 'deputy_officer', 'agent', 'viewer'] as const) {
      expect(mayApproveReset({ userId: OWNER, role, orgId: ORG, aal: 'aal2' }, waiting)).toEqual({ ok: false, reason: 'not_owner' })
    }
    expect(mayApproveReset({ userId: OWNER, role: 'owner', orgId: 'org-demo-elsewhere', aal: 'aal2' }, waiting)).toEqual({ ok: false, reason: 'not_owner' })
    const approved = { ...secondFactorResets([event(E.requested, OFFICER), event(E.approved, OWNER)], NOW)[0]!, orgId: ORG }
    expect(mayApproveReset({ userId: OWNER, role: 'owner', orgId: ORG, aal: 'aal2' }, approved)).toEqual({ ok: true, resume: true })
    expect(mayApproveReset({ userId: OTHER_OWNER, role: 'owner', orgId: ORG, aal: 'aal2' }, approved)).toEqual({ ok: false, reason: 'not_waiting' })
    const lapsed = { ...waiting, status: 'lapsed' as const }
    expect(mayApproveReset({ userId: OWNER, role: 'owner', orgId: ORG, aal: 'aal2' }, lapsed)).toEqual({ ok: false, reason: 'not_waiting' })
  })

  it('takes a new request only when none waits or is half done', () => {
    expect(mayRequestReset(undefined)).toBe(true)
    const [waiting] = secondFactorResets([event(E.requested, OFFICER)], NOW)
    expect(mayRequestReset(waiting)).toBe(false)
    expect(mayRequestReset(waiting && { ...waiting, status: 'approved' })).toBe(false)
    expect(mayRequestReset(waiting && { ...waiting, status: 'done' })).toBe(true)
    expect(mayRequestReset(waiting && { ...waiting, status: 'lapsed' })).toBe(true)
  })
})
