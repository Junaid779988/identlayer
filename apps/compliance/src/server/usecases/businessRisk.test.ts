import { BRA_DIMENSION_IDS, emptyBra, type BraContent } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { businessRiskForOfficer, businessRiskVersion, saveBusinessRiskDraft, signOffBusinessRisk, UseCaseError } from './index'

function complete(): BraContent {
  const content = emptyBra()
  content.methodology = 'Each factor is rated for likelihood and impact on three levels by the officer.'
  content.appetite = 'medium'
  content.nationalAssessment = 'The sector guidance rates real estate inherent risk as high; we rate customers and transactions with that in mind.'
  for (const id of BRA_DIMENSION_IDS) {
    content.dimensions[id] = { likelihood: 'medium', impact: 'high', evidence: '', controls: 'Every party is identified, screened and reviewed by the officer.', controlStrength: 'strong', residual: 'medium', rationale: '' }
  }
  content.overall = 'medium'
  return content
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : `unexpected: ${String(error)}`
  }
}

describe('business risk assessment', () => {
  let h: Harness
  beforeEach(async () => {
    h = await seededHarness()
  })

  it('starts empty, with suggestions from the organisation records and a review date a year out', async () => {
    const view = await businessRiskForOfficer(h.as('officer'))
    expect(view.versions).toEqual([])
    expect(view.current).toBeNull()
    expect(view.draft).toBeNull()
    expect(view.nextDraftVersion).toBe(1)
    expect(view.review).toBe('not_signed')
    expect(view.basedOnRevisionId).toBeNull()
    expect(view.working).toEqual(emptyBra())
    expect(view.suggestedReviewDue).toBe('2027-12-09')
    expect(view.canPrepare).toBe(true)
    expect(view.canSign).toBe(true)
    /* The seed holds a cash deal and company buyers. */
    const cash = view.suggestions.find((item) => item.kind === 'cash')
    expect(cash?.count).toBeGreaterThan(0)
    expect(view.suggestions.find((item) => item.kind === 'company_customers')?.count).toBeGreaterThan(0)
    for (const dimension of view.dimensions) expect(dimension.sources.length).toBeGreaterThan(0)
    expect(view.rules.duty.map((source) => (source.kind === 'confirmed' ? source.requirementId : '')).slice(0, 2)).toEqual(['FL-049', 'FL-050'])
  })

  it('drafts, signs off and revises; both versions stay readable with the changes between them', async () => {
    const officer = h.as('officer')
    const first = await saveBusinessRiskDraft(officer, { content: emptyBra(), basedOnRevisionId: null })
    expect(first).toMatchObject({ version: 1, saved: true })

    /* An incomplete draft cannot be signed. */
    const blocked = await code(signOffBusinessRisk(officer, { revisionId: first.revisionId, reviewDue: '2027-12-09' }))
    expect(blocked).toBe('blocked')

    const second = await saveBusinessRiskDraft(officer, { content: complete(), basedOnRevisionId: first.revisionId })
    expect(second.version).toBe(1)
    let view = await businessRiskForOfficer(officer)
    expect(view.draft?.saves).toBe(2)
    expect(view.gaps).toEqual([])

    /* Saving the same content again records nothing new. */
    expect(await saveBusinessRiskDraft(officer, { content: complete(), basedOnRevisionId: second.revisionId })).toMatchObject({ saved: false, revisionId: second.revisionId })

    const signed = await signOffBusinessRisk(officer, { revisionId: second.revisionId, reviewDue: '2027-12-09', seniorManagement: { name: 'Omar Demo', role: 'Owner', approvedOn: '2026-12-09' } })
    expect(signed).toEqual({ version: 1, reviewDue: '2027-12-09' })
    view = await businessRiskForOfficer(officer)
    expect(view.current?.status).toBe('signed')
    expect(view.current?.signedBy).toEqual({ kind: 'person', name: 'Sara Demo' })
    expect(view.current?.seniorManagement?.name).toBe('Omar Demo')
    expect(view.draft).toBeNull()
    expect(view.review).toBe('current')
    expect(view.nextDraftVersion).toBe(2)
    expect(view.basedOnRevisionId).toBe(second.revisionId)

    const revised = complete()
    revised.dimensions.countries.likelihood = 'high'
    revised.dimensions.countries.residual = 'high'
    revised.dimensions.countries.rationale = 'New buyers from listed jurisdictions since the last version.'
    revised.overall = 'high'
    const third = await saveBusinessRiskDraft(h.as('deputy'), { content: revised, basedOnRevisionId: second.revisionId })
    expect(third.version).toBe(2)
    await signOffBusinessRisk(officer, { revisionId: third.revisionId, reviewDue: '2027-06-30' })

    view = await businessRiskForOfficer(officer)
    expect(view.versions.map((item) => [item.version, item.status])).toEqual([
      [1, 'signed'],
      [2, 'signed'],
    ])
    const one = await businessRiskVersion(officer, { version: 1 })
    expect(one.content.overall).toBe('medium')
    expect(one.changes).toEqual([])
    const two = await businessRiskVersion(officer, { version: 2 })
    expect(two.previous?.version).toBe(1)
    expect(two.changes).toEqual([
      { dimension: null, field: 'overall', before: 'medium', after: 'high' },
      { dimension: 'countries', field: 'likelihood', before: 'medium', after: 'high' },
      { dimension: 'countries', field: 'residual', before: 'medium', after: 'high' },
      { dimension: 'countries', field: 'rationale', before: null, after: 'New buyers from listed jurisdictions since the last version.' },
    ])
    expect(two.outsideAppetite).toEqual(['countries'])
    expect(two.suggested.countries).toEqual({ inherent: 'high', residual: 'medium' })
    expect(await code(businessRiskVersion(officer, { version: 3 }))).toBe('not_found')
  })

  it('refuses a save based on an old revision, and a sign-off of anything but the latest save', async () => {
    const officer = h.as('officer')
    const first = await saveBusinessRiskDraft(officer, { content: complete(), basedOnRevisionId: null })
    expect(await code(saveBusinessRiskDraft(officer, { content: emptyBra(), basedOnRevisionId: null }))).toBe('conflict')
    const changed = complete()
    changed.methodology = 'Changed by the deputy.'
    await saveBusinessRiskDraft(h.as('deputy'), { content: changed, basedOnRevisionId: first.revisionId })
    expect(await code(signOffBusinessRisk(officer, { revisionId: first.revisionId, reviewDue: '2027-12-09' }))).toBe('conflict')
  })

  it('wants a review date after today and a complete senior management record or none', async () => {
    const officer = h.as('officer')
    const saved = await saveBusinessRiskDraft(officer, { content: complete(), basedOnRevisionId: null })
    expect(await code(signOffBusinessRisk(officer, { revisionId: saved.revisionId, reviewDue: '2026-12-09' }))).toBe('invalid_input')
    expect(await code(signOffBusinessRisk(officer, { revisionId: saved.revisionId, reviewDue: '2027-02-30' }))).toBe('invalid_input')
    expect(await code(signOffBusinessRisk(officer, { revisionId: saved.revisionId, reviewDue: '2027-12-09', seniorManagement: { name: 'Omar Demo', role: '', approvedOn: '' } }))).toBe('invalid_input')
    expect(await code(signOffBusinessRisk(officer, { revisionId: saved.revisionId, reviewDue: '2027-12-09', seniorManagement: { name: '', role: '', approvedOn: '' } }))).toBe('ok')
  })

  it('lets the owner read and nothing more, and the deputy draft and sign', async () => {
    const owner = h.as('owner')
    const view = await businessRiskForOfficer(owner)
    expect(view.canPrepare).toBe(false)
    expect(view.canSign).toBe(false)
    expect(await code(saveBusinessRiskDraft(owner, { content: complete(), basedOnRevisionId: null }))).toBe('not_permitted')
    const deputy = h.as('deputy')
    const saved = await saveBusinessRiskDraft(deputy, { content: complete(), basedOnRevisionId: null })
    expect(await code(signOffBusinessRisk(owner, { revisionId: saved.revisionId, reviewDue: '2027-12-09' }))).toBe('not_permitted')
    expect(await code(signOffBusinessRisk(deputy, { revisionId: saved.revisionId, reviewDue: '2027-12-09' }))).toBe('ok')
  })

  it('refuses agents, viewers, developers, platform staff and an unassigned managed officer, and hides the records from them', async () => {
    await saveBusinessRiskDraft(h.as('officer'), { content: complete(), basedOnRevisionId: null })
    for (const persona of ['agent', 'agent-2', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      expect(await code(businessRiskForOfficer(h.as(persona))), persona).toBe('not_permitted')
      expect(await code(businessRiskVersion(h.as(persona), { version: 1 })), persona).toBe('not_permitted')
      expect(await code(saveBusinessRiskDraft(h.as(persona), { content: complete(), basedOnRevisionId: null })), persona).toBe('not_permitted')
    }
    expect(await code(businessRiskForOfficer(h.as('managed-officer', DEMO_ORGS.realty.id)))).not.toBe('ok')
    /* The store itself shows an agent no programme row and no officer-only event. */
    const agent = h.as('agent')
    expect(await agent.store.riskAssessments.list(agent.orgId)).toEqual([])
    const events = await agent.store.events.list({ userId: 'user-demo-agent', orgId: agent.orgId, role: 'agent', orgType: 'brokerage' }, agent.orgId)
    expect(events.some((event) => event.kind.startsWith('programme.'))).toBe(false)
  })

  it('lets a managed officer named for a client assess and sign for that client', async () => {
    const managed = h.as('managed-officer', DEMO_ORGS.estates.id)
    const saved = await saveBusinessRiskDraft(managed, { content: complete(), basedOnRevisionId: null })
    expect(await code(signOffBusinessRisk(managed, { revisionId: saved.revisionId, reviewDue: '2027-12-09' }))).toBe('ok')
    /* Nothing of it shows at Demo Realty. */
    expect((await businessRiskForOfficer(h.as('officer'))).versions).toEqual([])
  })

  it('writes an officer-only event for every save and sign-off', async () => {
    const officer = h.as('officer')
    const saved = await saveBusinessRiskDraft(officer, { content: complete(), basedOnRevisionId: null })
    await signOffBusinessRisk(officer, { revisionId: saved.revisionId, reviewDue: '2027-12-09' })
    const events = await officer.store.events.list({ userId: 'user-demo-officer', orgId: officer.orgId, role: 'officer', orgType: 'brokerage' }, officer.orgId, { subjectType: 'programme' })
    expect(events.map((event) => [event.kind, event.officerOnly])).toEqual([
      ['programme.risk_assessment.saved', true],
      ['programme.risk_assessment.signed_off', true],
    ])
  })

  it('is overdue once the review date has passed', async () => {
    const officer = h.as('officer')
    const saved = await saveBusinessRiskDraft(officer, { content: complete(), basedOnRevisionId: null })
    await signOffBusinessRisk(officer, { revisionId: saved.revisionId, reviewDue: '2027-01-15' })
    h.now = new Date('2027-01-20T06:00:00.000Z')
    const view = await businessRiskForOfficer(h.as('officer'))
    expect(view.review).toBe('overdue')
    expect(view.daysToReview).toBe(-5)
  })
})
