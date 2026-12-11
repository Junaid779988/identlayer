import { describe, expect, it } from 'vitest'
import { canSubmitLink, linkFlowSteps, linkIdentityState, linkStepDone, nextLinkStep, ownershipToDeclare, arrangementToDeclare, type LinkFlowProgress } from './linkFlow'
import type { PartyGraph, PartyLink, PartyNode } from './types'

const person = (id: string): PartyNode => ({ id, kind: 'individual', displayName: `Demo ${id}`, identityVerified: false })
const company = (id: string): PartyNode => ({ id, kind: 'company', displayName: `Demo ${id} Ltd`, identityVerified: false })
const owns = (entityId: string, holderId: string, percent: number): PartyLink => ({ id: `${entityId}-${holderId}`, entityId, holderId, role: 'owner', ownershipPercent: percent, controlBasis: 'shares' })
const runs = (entityId: string, holderId: string): PartyLink => ({ id: `${entityId}-${holderId}-smo`, entityId, holderId, role: 'director', controlBasis: 'senior_managing_official' })
const graph = (parties: PartyNode[], links: PartyLink[]): PartyGraph => ({ rootId: 'co', parties: [company('co'), ...parties], links })
const yes = { managingOfficialAccepted: true }

describe('linkFlowSteps', () => {
  it('gives a person buying or selling four steps, in order', () => {
    expect(linkFlowSteps({ role: 'customer', ownershipRequired: false, fundsRequired: true })).toEqual(['consent', 'identity', 'funds', 'review'])
    expect(linkFlowSteps({ role: 'seller', ownershipRequired: false, fundsRequired: true })).toEqual(['consent', 'identity', 'funds', 'review'])
  })

  it('adds the owners step for a company, before the funds', () => {
    expect(linkFlowSteps({ role: 'customer', ownershipRequired: true, fundsRequired: true })).toEqual(['consent', 'identity', 'owners', 'funds', 'review'])
  })

  it('asks someone named as an owner for their identity only', () => {
    expect(linkFlowSteps({ role: 'owner', ownershipRequired: false, fundsRequired: true })).toEqual(['consent', 'identity', 'review'])
  })

  it('leaves the funds step out where the pack does not ask for it', () => {
    expect(linkFlowSteps({ role: 'customer', ownershipRequired: false, fundsRequired: false })).toEqual(['consent', 'identity', 'review'])
  })
})

describe('linkIdentityState', () => {
  const row = (status: string, reviewAnswer: string | null, createdAt: string, rejectType?: string | null) => ({ status, reviewAnswer, createdAt, rejectType })

  it('is open before any check and pending while the provider has it', () => {
    expect(linkIdentityState([])).toBe('open')
    expect(linkIdentityState([row('pending', null, '2026-12-09T06:00:00.000Z')])).toBe('pending')
  })

  it('is passed once any check passed, whatever came before or after', () => {
    expect(linkIdentityState([row('completed', 'RED', '2026-12-09T06:00:00.000Z'), row('completed', 'GREEN', '2026-12-09T06:05:00.000Z')])).toBe('passed')
    expect(linkIdentityState([row('completed', 'GREEN', '2026-12-09T06:00:00.000Z'), row('pending', null, '2026-12-09T06:05:00.000Z')])).toBe('passed')
  })

  it('asks for another try unless the provider said the answer is final', () => {
    expect(linkIdentityState([row('completed', 'RED', '2026-12-09T06:00:00.000Z')])).toBe('retry')
    expect(linkIdentityState([row('completed', 'RED', '2026-12-09T06:00:00.000Z', 'RETRY')])).toBe('retry')
    expect(linkIdentityState([row('completed', 'RED', '2026-12-09T06:00:00.000Z', 'FINAL')])).toBe('failed')
  })

  it('takes the later row when two were written in the same instant', () => {
    const at = '2026-12-09T06:00:00.000Z'
    expect(linkIdentityState([row('completed', 'RED', at, 'RETRY'), row('completed', 'RED', at, 'FINAL')])).toBe('failed')
    expect(linkIdentityState([row('completed', 'RED', at, 'FINAL'), row('pending', null, at)])).toBe('pending')
  })

  it('goes by the latest check', () => {
    expect(linkIdentityState([row('completed', 'RED', '2026-12-09T06:00:00.000Z', 'FINAL'), row('pending', null, '2026-12-09T06:05:00.000Z')])).toBe('pending')
    expect(linkIdentityState([row('completed', 'RED', '2026-12-09T06:05:00.000Z', 'FINAL'), row('completed', 'RED', '2026-12-09T06:00:00.000Z', 'RETRY')])).toBe('failed')
  })
})

describe('nextLinkStep and canSubmitLink', () => {
  const steps = linkFlowSteps({ role: 'customer', ownershipRequired: true, fundsRequired: true })
  const start: LinkFlowProgress = { consent: false, identity: 'open', ownersComplete: false, fundsDeclared: 0 }

  it('walks the steps in order and resumes at the first one still open', () => {
    expect(nextLinkStep(steps, start)).toBe('consent')
    expect(nextLinkStep(steps, { ...start, consent: true })).toBe('identity')
    expect(nextLinkStep(steps, { ...start, consent: true, identity: 'retry' })).toBe('identity')
    expect(nextLinkStep(steps, { ...start, consent: true, identity: 'passed' })).toBe('owners')
    expect(nextLinkStep(steps, { ...start, consent: true, identity: 'passed', ownersComplete: true })).toBe('funds')
    expect(nextLinkStep(steps, { consent: true, identity: 'passed', ownersComplete: true, fundsDeclared: 1 })).toBe('review')
  })

  it('never strands someone whose check is with the provider or cannot be tried again', () => {
    expect(linkStepDone('identity', { ...start, identity: 'pending' })).toBe(true)
    expect(linkStepDone('identity', { ...start, identity: 'failed' })).toBe(true)
    expect(linkStepDone('identity', { ...start, identity: 'retry' })).toBe(false)
  })

  it('allows submitting only when every step before review is done', () => {
    expect(canSubmitLink(steps, { consent: true, identity: 'passed', ownersComplete: true, fundsDeclared: 0 })).toBe(false)
    expect(canSubmitLink(steps, { consent: true, identity: 'failed', ownersComplete: true, fundsDeclared: 2 })).toBe(true)
    expect(canSubmitLink(steps, { consent: false, identity: 'passed', ownersComplete: true, fundsDeclared: 2 })).toBe(false)
    const ownerSteps = linkFlowSteps({ role: 'owner', ownershipRequired: false, fundsRequired: true })
    expect(canSubmitLink(ownerSteps, { consent: true, identity: 'passed', ownersComplete: false, fundsDeclared: 0 })).toBe(true)
  })
})

describe('ownershipToDeclare', () => {
  it('asks for owners when none are listed', () => {
    const result = ownershipToDeclare(graph([], []), 25, yes)
    expect(result.complete).toBe(false)
    expect(result.blocking).toEqual([{ kind: 'owners_missing', entityId: 'co' }])
  })

  it('is complete with one person at or above the threshold', () => {
    const result = ownershipToDeclare(graph([person('a')], [owns('co', 'a', 100)]), 25, yes)
    expect(result).toMatchObject({ complete: true, blocking: [], notes: [] })
    expect(result.trace.beneficialOwners.map((owner) => owner.partyId)).toEqual(['a'])
  })

  it('keeps asking until a company that owns the customer has its own owners, down to people', () => {
    const oneLayer = ownershipToDeclare(graph([company('parent')], [owns('co', 'parent', 80)]), 25, yes)
    expect(oneLayer.blocking).toEqual([{ kind: 'owners_missing', entityId: 'parent' }])
    const twoLayers = ownershipToDeclare(graph([company('parent'), person('a')], [owns('co', 'parent', 80), owns('parent', 'a', 100)]), 25, yes)
    expect(twoLayers.complete).toBe(true)
    expect(twoLayers.trace.beneficialOwners[0]).toMatchObject({ partyId: 'a', effectivePercent: 80 })
  })

  it('notes a part of the company with no owner listed, without holding the step up', () => {
    const result = ownershipToDeclare(graph([person('a')], [owns('co', 'a', 40)]), 25, yes)
    expect(result.complete).toBe(true)
    expect(result.notes).toEqual([{ kind: 'stake_unrecorded', entityId: 'co', unrecordedPercent: 60 }])
  })

  it('asks for the senior managing official when nobody listed reaches the threshold', () => {
    const small = [person('a'), person('b'), person('c'), person('d'), person('e')]
    const links = small.map((owner) => owns('co', owner.id, 20))
    const without = ownershipToDeclare(graph(small, links), 25, yes)
    expect(without.blocking).toEqual([{ kind: 'managing_official_missing', entityId: 'co' }])
    const withOfficial = ownershipToDeclare(graph([...small, person('boss')], [...links, runs('co', 'boss')]), 25, yes)
    expect(withOfficial.complete).toBe(true)
  })

  it('accepts an official alone as the statement that nobody reaches the threshold, only where the pack has that check', () => {
    const official = graph([person('boss')], [runs('co', 'boss')])
    expect(ownershipToDeclare(official, 25, yes).complete).toBe(true)
    expect(ownershipToDeclare(official, 25, { managingOfficialAccepted: false }).blocking).toEqual([{ kind: 'owners_missing', entityId: 'co' }])
  })

  it('does not ask for an official the pack has no check for', () => {
    const result = ownershipToDeclare(graph([person('a')], [owns('co', 'a', 10)]), 25, { managingOfficialAccepted: false })
    expect(result.complete).toBe(true)
  })

  it('reports records the holder cannot correct as a note, once per company, and never hangs on a loop', () => {
    const looped = graph([company('parent')], [owns('co', 'parent', 60), owns('parent', 'co', 60), owns('co', 'parent', 70)])
    const result = ownershipToDeclare(looped, 25, yes)
    expect(result.notes.filter((note) => note.kind === 'records_need_correcting' && note.entityId === 'co')).toHaveLength(1)
  })
})

describe('arrangementToDeclare (trusts pass)', () => {
  const trust = (extra: Partial<PartyNode> = {}): PartyNode => ({ id: 't', kind: 'legal_arrangement', displayName: 'Demo Trust', identityVerified: false, ...extra })
  const party = (holderId: string, role: PartyLink['role']): PartyLink => ({ id: `t-${holderId}`, entityId: 't', holderId, role })
  const roles = ['trustee', 'settlor', 'beneficiary'] as const

  it('asks for every required role while nobody is recorded', () => {
    expect(arrangementToDeclare({ rootId: 't', parties: [trust()], links: [] }, roles)).toEqual({ complete: false, missingRoles: ['trustee', 'settlor', 'beneficiary'] })
  })

  it('is complete once each role has someone, a protector being optional', () => {
    const links = [party('a', 'trustee'), party('b', 'settlor'), party('c', 'beneficiary')]
    expect(arrangementToDeclare({ rootId: 't', parties: [trust(), person('a'), person('b'), person('c')], links }, roles)).toEqual({ complete: true, missingRoles: [] })
  })

  it('takes a recorded class of beneficiaries in place of named ones, and nothing else in place of a role', () => {
    const links = [party('a', 'trustee')]
    expect(arrangementToDeclare({ rootId: 't', parties: [trust({ beneficiaryClassRecorded: true }), person('a')], links }, roles).missingRoles).toEqual(['settlor'])
  })

  it('counts only roles directly beneath the trust, never an owner of a company in it', () => {
    const links: PartyLink[] = [party('co', 'trustee'), { id: 'x', entityId: 'co', holderId: 'b', role: 'settlor' }]
    expect(arrangementToDeclare({ rootId: 't', parties: [trust(), company('co'), person('b')], links }, roles).missingRoles).toEqual(['settlor', 'beneficiary'])
  })
})
