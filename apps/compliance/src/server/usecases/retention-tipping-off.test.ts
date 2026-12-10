/**
 * Review of the jobs pass: a retention event can name an investigation or a
 * judgment (investigation_completed, final_judgment, inspection_completed).
 * Nobody outside compliance may learn of one, through the events or through
 * the retention events themselves (CLAUDE.md rule 3).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { placeLegalHold, recordDecision, recordRetentionEvent, releaseLegalHold, retentionForOfficer, UseCaseError } from '.'

const REALTY = DEMO_ORGS.realty.id
const AGENT = { userId: 'user-demo-agent', orgId: REALTY, role: 'agent' as const, orgType: 'brokerage' as const }
const VIEWER = { userId: 'user-demo-viewer', orgId: REALTY, role: 'viewer' as const, orgType: 'brokerage' as const }

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

describe('retention events do not tip anyone off', () => {
  for (const kind of ['investigation_completed', 'final_judgment', 'inspection_completed'] as const) {
    it(`an agent and a viewer learn nothing when the officer records ${kind}`, async () => {
      const subject = { subjectType: 'deal', subjectId: h.seed.deals.creekVista } as const
      const agentBefore = await h.as('agent').store.events.list(AGENT, REALTY)
      const viewerBefore = await h.as('viewer').store.events.list(VIEWER, REALTY)
      await recordRetentionEvent(h.as('officer'), { ...subject, kind, occurredOn: '2026-12-01' })
      expect(await h.as('agent').store.events.list(AGENT, REALTY)).toEqual(agentBefore)
      expect(await h.as('viewer').store.events.list(VIEWER, REALTY)).toEqual(viewerBefore)
      expect(await h.as('agent').store.retentionEvents.list(REALTY)).toEqual([])
      expect(await h.as('viewer').store.retentionEvents.list(REALTY)).toEqual([])
      const officerEvents = await h.as('officer').store.events.list({ ...AGENT, userId: 'user-demo-officer', role: 'officer' }, REALTY, { subjectId: subject.subjectId })
      expect(officerEvents.filter((event) => event.kind === 'retention.recomputed').map((event) => event.officerOnly)).toEqual([true])
    })
  }

  it('a decline still reads as declined to the agent, with no retention event beside it', async () => {
    const subject = { subjectType: 'deal', subjectId: h.seed.deals.creekVista } as const
    await recordDecision(h.as('officer'), { ...subject, decision: 'exit_relationship', reason: 'Demo reason' })
    const kinds = (await h.as('agent').store.events.list(AGENT, REALTY, { subjectId: subject.subjectId })).map((event) => event.kind)
    expect(kinds).toContain('decision.recorded')
    expect(kinds).not.toContain('retention.recomputed')
  })
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : String(error)
  }
}

describe('legal holds across organisations', () => {
  it("another brokerage's officer can neither read, place on nor release a hold on this organisation's records", async () => {
    const subject = { subjectType: 'deal', subjectId: h.seed.deals.creekVista } as const
    const { hold } = await placeLegalHold(h.as('officer'), { ...subject, reason: 'Demo court order' })
    const outsider = h.as('dealer-officer')
    expect(await code(releaseLegalHold(outsider, { holdId: hold.id, reason: 'Demo' }))).toBe('not_found')
    expect(await code(placeLegalHold(outsider, { ...subject, reason: 'Demo' }))).toBe('not_found')
    expect(await code(retentionForOfficer(outsider, subject))).toBe('not_found')
    expect((await retentionForOfficer(h.as('officer'), subject)).underLegalHold).toBe(true)
  })

  it('a viewer and an agent cannot release a hold the officer placed', async () => {
    const subject = { subjectType: 'party', subjectId: h.seed.parties.palmCourtBuyer } as const
    const { hold } = await placeLegalHold(h.as('officer'), { ...subject, reason: 'Demo court order' })
    expect(await code(releaseLegalHold(h.as('viewer'), { holdId: hold.id, reason: 'Demo' }))).toBe('not_permitted')
    expect(await code(releaseLegalHold(h.as('agent'), { holdId: hold.id, reason: 'Demo' }))).toBe('not_permitted')
  })
})
