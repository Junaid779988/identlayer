import { describe, expect, it } from 'vitest'
import type { UserMembership } from '@identlayer/db'
import { chooseMembership, displayNameFor, mapSession } from './session-map'
import type { AuthUser } from './provider'

const user: AuthUser = { userId: '5b7f0b3e-6f1e-4c55-9a3e-2d1c0b9a8f70', email: 'sara.demo@example.com', displayName: 'Sara Demo', aal: 'aal1' }
const realty: UserMembership = { orgId: 'a0000000-0000-4000-8000-000000000001', role: 'officer', mfaRequired: true, orgType: 'brokerage', orgName: 'Demo Realty', createdAt: '2026-12-01T09:00:00.000Z' }
const desk: UserMembership = { orgId: 'a0000000-0000-4000-8000-000000000002', role: 'officer', mfaRequired: true, orgType: 'managed_service', orgName: 'Demo Compliance Desk', createdAt: '2026-12-05T09:00:00.000Z' }

describe('mapping a Supabase session to a membership', () => {
  it('signs nobody in who has no membership', () => {
    expect(mapSession(user, [])).toBeNull()
  })

  it('takes role and organisation from the membership and the level from the session', () => {
    expect(mapSession(user, [realty])).toEqual({
      userId: user.userId,
      orgId: realty.orgId,
      role: 'officer',
      orgType: 'brokerage',
      displayName: 'Sara Demo',
      orgName: 'Demo Realty',
      aal: 'aal1',
      sectorPackId: null,
    })
  })

  it('carries the organisation sector, so a sector workspace is the person home', () => {
    const provider: UserMembership = { ...realty, orgName: 'Demo Corporate Services', sectorPackId: 'ae.csp' }
    expect(mapSession(user, [provider])?.sectorPackId).toBe('ae.csp')
  })

  it('works in the chosen organisation, else the oldest, and ignores a choice the person has no membership in', () => {
    expect(chooseMembership([desk, realty])?.orgId).toBe(realty.orgId)
    expect(chooseMembership([desk, realty], desk.orgId)?.orgId).toBe(desk.orgId)
    expect(chooseMembership([desk, realty], 'a0000000-0000-4000-8000-000000000099')?.orgId).toBe(realty.orgId)
  })

  it('shows a name even when none was given', () => {
    expect(displayNameFor({ ...user, displayName: null })).toBe('sara.demo')
    expect(displayNameFor({ ...user, displayName: null, email: null })).toBe('Signed in')
  })
})
