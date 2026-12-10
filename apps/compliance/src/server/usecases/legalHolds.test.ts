import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { issueBuyerFile, placeLegalHold, recordDecision, recordRetentionEvent, releaseLegalHold, retentionForOfficer, UseCaseError } from '.'

const REALTY = DEMO_ORGS.realty.id
const OFFICER = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer' as const, orgType: 'brokerage' as const }
const AGENT = { userId: 'user-demo-agent', orgId: REALTY, role: 'agent' as const, orgType: 'brokerage' as const }

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : String(error)
  }
}

describe('legal holds', () => {
  it('the named officer places one, with a reason, and releases it once, with a reason', async () => {
    const subject = { subjectType: 'party', subjectId: h.seed.parties.palmCourtBuyer } as const
    const { hold } = await placeLegalHold(h.as('officer'), { ...subject, reason: 'Demo court order' })
    expect(await code(placeLegalHold(h.as('officer'), { ...subject, reason: 'Again' }))).toBe('conflict')
    expect((await retentionForOfficer(h.as('officer'), subject)).underLegalHold).toBe(true)
    const released = await releaseLegalHold(h.as('officer'), { holdId: hold.id, reason: 'Demo order lifted' })
    expect(released.hold).toMatchObject({ releasedBy: OFFICER.userId, releaseReason: 'Demo order lifted', releasedAt: h.now.toISOString() })
    expect(await code(releaseLegalHold(h.as('officer'), { holdId: hold.id, reason: 'Twice' }))).toBe('conflict')
    const view = await retentionForOfficer(h.as('officer'), subject)
    expect(view.underLegalHold).toBe(false)
    expect(view.holds).toHaveLength(1)
    expect(view.purge).toBe('off')
  })

  it('needs a reason, and only the named officer may place or release one', async () => {
    const subject = { subjectType: 'deal', subjectId: h.seed.deals.creekVista } as const
    expect(await code(placeLegalHold(h.as('officer'), { ...subject, reason: '   ' }))).toBe('invalid_input')
    for (const persona of ['agent', 'owner', 'viewer'] as const) {
      expect(await code(placeLegalHold(h.as(persona), { ...subject, reason: 'Demo' })), persona).toBe('not_permitted')
    }
    const { hold } = await placeLegalHold(h.as('officer'), { ...subject, reason: 'Demo court order' })
    expect(await code(releaseLegalHold(h.as('owner'), { holdId: hold.id, reason: 'Demo' }))).toBe('not_permitted')
  })

  it('an agent learns nothing: no hold, no event, no change on the deal', async () => {
    const subject = { subjectType: 'deal', subjectId: h.seed.deals.creekVista } as const
    const agent = h.as('agent')
    const before = await agent.store.events.list(AGENT, REALTY)
    const dealBefore = await agent.store.deals.get(REALTY, subject.subjectId)
    const { hold } = await placeLegalHold(h.as('officer'), { ...subject, reason: 'Demo court order' })
    await releaseLegalHold(h.as('officer'), { holdId: hold.id, reason: 'Demo order lifted' })
    expect(await agent.store.legalHolds.list(REALTY)).toEqual([])
    expect(await agent.store.events.list(AGENT, REALTY)).toEqual(before)
    expect(await agent.store.deals.get(REALTY, subject.subjectId)).toEqual(dealBefore)
    expect(await code(retentionForOfficer(agent, subject))).toBe('not_permitted')
    const officerEvents = await h.as('officer').store.events.list(OFFICER, REALTY, { subjectId: subject.subjectId })
    expect(officerEvents.filter((event) => event.kind.startsWith('legal_hold.')).map((event) => [event.kind, event.officerOnly])).toEqual([
      ['legal_hold.placed', true],
      ['legal_hold.released', true],
    ])
  })

  it('the owner may read retention, without the controls', async () => {
    const view = await retentionForOfficer(h.as('owner'), { subjectType: 'deal', subjectId: h.seed.deals.creekVista })
    expect(view.canManageHolds).toBe(false)
    expect((await retentionForOfficer(h.as('officer'), { subjectType: 'deal', subjectId: h.seed.deals.creekVista })).canManageHolds).toBe(true)
  })
})

describe('retention wired into the flows', () => {
  it('declining a party records the end of the relationship and sets its date', async () => {
    const subject = { subjectType: 'party', subjectId: h.seed.parties.palmCourtBuyer } as const
    expect((await retentionForOfficer(h.as('officer'), subject)).retainUntil).toBeNull()
    await recordDecision(h.as('officer'), { ...subject, decision: 'decline', reason: 'Demo declined' })
    const view = await retentionForOfficer(h.as('officer'), subject)
    expect(view.events).toEqual([expect.objectContaining({ kind: 'relationship_ended', occurredOn: '2026-12-09' })])
    expect(view.retainUntil).toBe('2031-12-09')
  })

  it('a hold decision is not the end of a relationship', async () => {
    const subject = { subjectType: 'deal', subjectId: h.seed.deals.creekVista } as const
    await recordDecision(h.as('officer'), { ...subject, decision: 'hold', reason: 'Demo waiting' })
    expect((await retentionForOfficer(h.as('officer'), subject)).events).toEqual([])
  })

  it('an investigation completed is an event the period runs from', async () => {
    const subject = { subjectType: 'deal', subjectId: h.seed.deals.cleared } as const
    const { retention } = await recordRetentionEvent(h.as('officer'), { ...subject, kind: 'investigation_completed', occurredOn: '2027-02-01' })
    expect(retention.retainUntil).toBe('2032-02-01')
  })

  it('a buyer file carries the buyer retention date at issue', async () => {
    const deal = h.seed.deals.cleared
    const buyer = (await h.host.store.dealParties.list(REALTY, { dealId: deal })).find((row) => row.side === 'buyer')!.partyId
    await recordRetentionEvent(h.as('officer'), { subjectType: 'party', subjectId: buyer, kind: 'occasional_transaction_completed', occurredOn: '2026-12-01' })
    const issued = await issueBuyerFile(h.as('officer'), { dealId: deal, partyId: buyer })
    expect(issued.file.retainUntil).toBe('2031-12-01')
    const pdf = await h.host.store.files.get(REALTY, issued.pdf.fileId)
    expect(pdf?.retainUntil).toBe('2031-12-01')
  })
})
