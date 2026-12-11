import { describe, expect, it } from 'vitest'
import { decidersOf, mayDecideFor, type DeciderFacts } from './deciders'

const CLIENT = 'org-demo-client'
const DESK = 'org-demo-desk'
const OTHER_DESK = 'org-demo-desk-2'

function facts(overrides: Partial<DeciderFacts> = {}): DeciderFacts {
  return {
    orgId: CLIENT,
    orgType: 'brokerage',
    members: [
      { userId: 'owner', role: 'owner' },
      { userId: 'own-officer', role: 'officer' },
      { userId: 'deputy', role: 'deputy_officer' },
      { userId: 'agent', role: 'agent' },
    ],
    desk: [{ deskOrgId: DESK, userId: 'desk-officer', deskRole: 'officer', namedAsOfficer: true }],
    approval: { status: 'approved', officerUserId: 'own-officer' },
    ...overrides,
  }
}

const who = (input: DeciderFacts) => decidersOf(input).map((row) => [row.userId, row.orgId, row.role, row.basis])

describe('decidersOf: who may decide for an organisation now', () => {
  it('is the officer the accepted approval names, then the deputies; a named desk officer the approval does not name does not count', () => {
    expect(who(facts())).toEqual([
      ['own-officer', CLIENT, 'officer', 'approved_officer'],
      ['deputy', CLIENT, 'deputy_officer', 'deputy'],
    ])
  })

  it('moves to the desk officer when the accepted approval names them: the client\'s own officer stops counting, the deputy still decides', () => {
    const moved = facts({ approval: { status: 'approved', officerUserId: 'desk-officer' } })
    expect(who(moved)).toEqual([
      ['desk-officer', DESK, 'officer', 'approved_desk_officer'],
      ['deputy', CLIENT, 'deputy_officer', 'deputy'],
    ])
    expect(mayDecideFor(moved, { userId: 'own-officer', orgId: CLIENT })).toBe(false)
    expect(mayDecideFor(moved, { userId: 'desk-officer', orgId: DESK })).toBe(true)
    /* Their membership decides where they are read: the desk officer is not a member of the client. */
    expect(mayDecideFor(moved, { userId: 'desk-officer', orgId: CLIENT })).toBe(false)
    expect(mayDecideFor(moved, { userId: 'deputy', orgId: CLIENT })).toBe(true)
  })

  it('drops the desk officer once the desk no longer names them, even with the approval naming them (question 282)', () => {
    const assisting = facts({ approval: { status: 'approved', officerUserId: 'desk-officer' }, desk: [{ deskOrgId: DESK, userId: 'desk-officer', deskRole: 'officer', namedAsOfficer: false }] })
    expect(who(assisting)).toEqual([['deputy', CLIENT, 'deputy_officer', 'deputy']])
    const gone = facts({ approval: { status: 'approved', officerUserId: 'desk-officer' }, desk: [] })
    expect(who(gone)).toEqual([['deputy', CLIENT, 'deputy_officer', 'deputy']])
  })

  it('never counts a desk deputy, named or not, nor a desk officer at another desk the approval does not name', () => {
    const deputyAtDesk = facts({
      approval: { status: 'approved', officerUserId: 'desk-deputy' },
      desk: [
        { deskOrgId: DESK, userId: 'desk-deputy', deskRole: 'deputy_officer', namedAsOfficer: true },
        { deskOrgId: OTHER_DESK, userId: 'other-desk-officer', deskRole: 'officer', namedAsOfficer: true },
      ],
    })
    expect(who(deputyAtDesk)).toEqual([['deputy', CLIENT, 'deputy_officer', 'deputy']])
  })

  it('counts nobody before the first acceptance, while a newer upload waits, or after it is returned (question 283)', () => {
    for (const status of ['none', 'submitted', 'returned'] as const) {
      expect(decidersOf(facts({ approval: { status, officerUserId: status === 'none' ? null : 'own-officer' } }))).toEqual([])
    }
  })

  it('counts only the named officer among several officers of the brokerage', () => {
    const two = facts({ members: [{ userId: 'own-officer', role: 'officer' }, { userId: 'second-officer', role: 'officer' }] })
    expect(who(two)).toEqual([['own-officer', CLIENT, 'officer', 'approved_officer']])
  })

  it('counts a deputy the approval names as a deputy, once', () => {
    const named = facts({ approval: { status: 'approved', officerUserId: 'deputy' } })
    expect(who(named)).toEqual([['deputy', CLIENT, 'deputy_officer', 'deputy']])
  })

  it('counts nobody at an organisation that is not a brokerage (brief 5)', () => {
    for (const orgType of ['developer', 'managed_service', 'platform'] as const) expect(decidersOf(facts({ orgType }))).toEqual([])
  })

  it('never counts the owner, an admin, an agent or a viewer, whoever the approval names', () => {
    const roles = ['owner', 'admin', 'agent', 'viewer'] as const
    for (const role of roles) {
      const input = facts({ members: [{ userId: 'person', role }], desk: [], approval: { status: 'approved', officerUserId: 'person' } })
      expect(decidersOf(input)).toEqual([])
    }
  })
})
