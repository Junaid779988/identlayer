import { readEngagementRecords } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { DEMO_ORGS } from '../personas'
import { seededHarness, type Harness } from '../../test/harness'
import {
  addEngagementOwner,
  assessEngagementRisk,
  checkEngagementParty,
  confirmEngagementControl,
  engagementForOfficer,
  engagementForStaff,
  engagementsForOfficer,
  engagementsForStaff,
  engagementWorkspace,
  flagSuspicion,
  openEngagement,
  recordDecision,
  recordEngagementRedFlag,
  UseCaseError,
} from './index'

const CSP = DEMO_ORGS.csp.id
const AUDITORS = DEMO_ORGS.auditors.id

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : String(error)
  }
}

async function openCompanyEngagement(h: Harness, staff: 'csp-staff' | 'auditors-staff' = 'csp-staff', serviceId = 'nominee_shareholder') {
  const opened = await openEngagement(h.as(staff), {
    serviceId,
    title: 'Demo engagement for a test',
    reference: 'DEMO-ENG-9001',
    client: { kind: 'company', displayName: 'Demo Test Holdings Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' },
  })
  const { ownerPartyId } = await addEngagementOwner(h.as(staff), {
    engagementId: opened.engagementId,
    parentPartyId: opened.clientPartyId,
    kind: 'individual',
    displayName: 'Demo Owner Test',
    ownershipPercent: 100,
  })
  return { ...opened, ownerPartyId }
}

describe('the engagement workspace gate', () => {
  it('opens to the two demo firms, each with its own pack and sector colour', async () => {
    const h = await seededHarness()
    expect(await engagementWorkspace(h.as('csp-staff'))).toMatchObject({ packId: 'ae.csp', sector: 'iris', canWrite: true, isOfficer: false })
    expect(await engagementWorkspace(h.as('auditors-officer'))).toMatchObject({ packId: 'ae.auditors', sector: 'rose', isOfficer: true })
    const services = (await engagementWorkspace(h.as('csp-staff'))).services
    expect(services.map((service) => service.id)).toContain('formation_agent')
    for (const service of services) expect(service.source).toMatchObject({ kind: 'confirmed', requirementId: 'ER-019' })
  })

  it('stays shut to a real estate brokerage and to a firm that is not a demo one', async () => {
    const h = await seededHarness()
    expect(await code(engagementWorkspace(h.as('agent')))).toBe('not_configured')
    expect(await code(engagementsForStaff(h.as('officer')))).toBe('not_configured')
    /* The same firm under an id that is not a demo one: the availability list keeps the sector closed. */
    const real = await h.host.store.organisations.insert({ ...(await h.host.store.organisations.get(CSP))!, id: 'org-real-csp', slug: 'real-csp' })
    await h.host.store.memberships.insert(real.id, { userId: 'user-real-csp-staff', role: 'agent', mfaRequired: false })
    const { buildUserCtx } = await import('../ctx-factory')
    const ctx = buildUserCtx(h.base(), { userId: 'user-real-csp-staff', orgId: real.id, role: 'agent', orgType: 'brokerage' })
    expect(await code(engagementWorkspace(ctx))).toBe('not_configured')
  })
})

describe('opening an engagement', () => {
  it('records the covered service and the client, as the staff member who opened it', async () => {
    const h = await seededHarness()
    const opened = await openCompanyEngagement(h, 'csp-staff', 'trustee')
    const view = await engagementForStaff(h.as('csp-staff'), { engagementId: opened.engagementId })
    expect(view).toMatchObject({ serviceId: 'trustee', title: 'Demo engagement for a test', reference: 'DEMO-ENG-9001', outcome: 'with_compliance' })
    expect(view.service.source).toMatchObject({ requirementId: 'ER-019' })
    expect(view.controlsCount).toBeGreaterThan(0)
    expect(view.clientParty).toMatchObject({ name: 'Demo Test Holdings Ltd', identity: 'not_started', screened: false })
    expect(view.owners.map((owner) => owner.name)).toEqual(['Demo Owner Test'])
    const deal = await h.host.store.deals.get(CSP, opened.engagementId)
    expect(deal).toMatchObject({ sector: 'ae.csp', unit: 'trustee', permitOrTitleReference: 'DEMO-ENG-9001', agentUserId: 'user-demo-csp-staff', status: 'open' })
  })

  it('refuses a service the pack does not cover, and another sector\'s service', async () => {
    const h = await seededHarness()
    const client = { kind: 'individual' as const, displayName: 'Demo Client' }
    expect(await code(openEngagement(h.as('csp-staff'), { serviceId: 'bookkeeping', title: 'Demo books', client }))).toBe('invalid_input')
    expect(await code(openEngagement(h.as('csp-staff'), { serviceId: 'accounts', title: 'Demo accounts', client }))).toBe('invalid_input')
    expect(await code(openEngagement(h.as('auditors-staff'), { serviceId: 'accounts', title: 'Demo accounts', client }))).toBe('ok')
  })

  it('keeps one firm\'s engagements away from the other firm and from real estate', async () => {
    const h = await seededHarness()
    const opened = await openCompanyEngagement(h)
    expect(await code(engagementForStaff(h.as('auditors-staff'), { engagementId: opened.engagementId }))).toBe('not_found')
    expect(await code(engagementForOfficer(h.as('auditors-officer'), { engagementId: opened.engagementId }))).toBe('not_found')
    expect(await code(addEngagementOwner(h.as('auditors-staff'), { engagementId: opened.engagementId, parentPartyId: opened.clientPartyId, kind: 'individual', displayName: 'Demo X' }))).toBe('not_found')
  })

  it('adds owners and runs checks only for parties on this engagement', async () => {
    const h = await seededHarness()
    const opened = await openCompanyEngagement(h)
    const seeded = h.seed.engagements.csp
    expect(await code(checkEngagementParty(h.as('csp-staff'), { engagementId: opened.engagementId, partyId: seeded.clientPartyId }))).toBe('not_found')
    expect(await code(addEngagementOwner(h.as('csp-staff'), { engagementId: opened.engagementId, parentPartyId: seeded.clientPartyId, kind: 'individual', displayName: 'Demo X' }))).toBe('not_found')
  })
})

describe('checking the client', () => {
  it('runs the identity check and screening, and answers the same whether or not screening found something', async () => {
    const h = await seededHarness()
    const opened = await openCompanyEngagement(h)
    h.gateways.outcomes.set(opened.ownerPartyId, 'partial_match')
    const client = await checkEngagementParty(h.as('csp-staff'), { engagementId: opened.engagementId, partyId: opened.clientPartyId })
    const owner = await checkEngagementParty(h.as('csp-staff'), { engagementId: opened.engagementId, partyId: opened.ownerPartyId })
    expect(client).toEqual({ identity: 'passed', screened: true })
    expect(owner).toEqual(client)
    const card = (await engagementsForStaff(h.as('csp-staff'))).engagements.find((item) => item.engagementId === opened.engagementId)
    expect(card?.checks).toEqual({ identity: 'done', owners: 'done', screening: 'done', readyForCompliance: true })
    /* The officer sees the match the staff member never heard of. */
    const officer = await engagementForOfficer(h.as('csp-officer'), { engagementId: opened.engagementId })
    expect(officer.parties.find((party) => party.partyId === opened.ownerPartyId)?.possibleMatches).toBeGreaterThan(0)
  })
})

describe('red flags stay with the officer', () => {
  it('records a pack red flag for the named officer only', async () => {
    const h = await seededHarness()
    const opened = await openCompanyEngagement(h)
    const input = { engagementId: opened.engagementId, flagId: 'csp.flag.TC-241', note: 'Demo note: refused to give business information.' }
    for (const persona of ['csp-staff', 'auditors-officer', 'officer'] as const) expect(await code(recordEngagementRedFlag(h.as(persona), input)), persona).not.toBe('ok')
    expect(await code(recordEngagementRedFlag(h.as('csp-officer'), { ...input, flagId: 'aud.flag.AA-001' }))).toBe('invalid_input')
    expect(await code(recordEngagementRedFlag(h.as('csp-officer'), input))).toBe('ok')
    const view = await engagementForOfficer(h.as('csp-officer'), { engagementId: opened.engagementId })
    expect(view.redFlags.recorded.map((item) => item.flagId)).toEqual(['csp.flag.TC-241'])
    expect(view.redFlags.recorded[0]?.entries[0]).toMatchObject({ note: input.note, by: { kind: 'person', name: 'Hamdan Demo' } })
  })

  it('leaves everything staff can read exactly as it was, and hides the record and its event from them', async () => {
    const h = await seededHarness()
    const opened = await openCompanyEngagement(h)
    await checkEngagementParty(h.as('csp-staff'), { engagementId: opened.engagementId, partyId: opened.clientPartyId })
    const staff = h.as('csp-staff')
    const before = JSON.stringify([await engagementForStaff(staff, { engagementId: opened.engagementId }), await engagementsForStaff(staff), await staff.store.events.list(staff.caller as never, CSP)])
    await recordEngagementRedFlag(h.as('csp-officer'), { engagementId: opened.engagementId, flagId: 'csp.flag.TC-254', note: 'Demo note: asked for nominees to hide ownership.' })
    await assessEngagementRisk(h.as('csp-officer'), { engagementId: opened.engagementId, observations: ['offshore_or_opaque_structure'] })
    const after = JSON.stringify([await engagementForStaff(staff, { engagementId: opened.engagementId }), await engagementsForStaff(staff), await staff.store.events.list(staff.caller as never, CSP)])
    /* Only the officer's own assessment event and its rating on the party row may differ: neither is in what staff read. */
    expect(after).toBe(before)
    expect(after).not.toMatch(/red flag|TC-254|nominees to hide/i)
    expect(readEngagementRecords(await staff.store.riskAssessments.list(CSP))).toEqual([])
    expect(await code(staff.store.riskAssessments.append(CSP, { subjectType: 'engagement', subjectId: 'x', score: 0, rating: 'none', factors: [], engineVersion: 'engagement/1', packVersion: '0' }))).not.toBe('ok')
    expect(await code(engagementForOfficer(staff, { engagementId: opened.engagementId }))).toBe('not_permitted')
    expect(await code(engagementsForOfficer(staff))).toBe('not_permitted')
  })

  it('counts recorded flags in the officer\'s rating, while the rating on the client row ignores them', async () => {
    const h = await seededHarness()
    const opened = await openCompanyEngagement(h)
    const without = await assessEngagementRisk(h.as('csp-officer'), { engagementId: opened.engagementId })
    await recordEngagementRedFlag(h.as('csp-officer'), { engagementId: opened.engagementId, flagId: 'csp.flag.TC-242', note: 'Demo note.' })
    const withFlag = await assessEngagementRisk(h.as('csp-officer'), { engagementId: opened.engagementId })
    expect(withFlag.score).toBeGreaterThan(without.score)
    const view = await engagementForOfficer(h.as('csp-officer'), { engagementId: opened.engagementId })
    expect(view.risk.assessment?.reasons.some((reason) => reason.officerOnly)).toBe(true)
    const party = await h.host.store.parties.get(CSP, opened.clientPartyId)
    expect(party?.riskRating).toBe(without.rating)
    expect(await code(assessEngagementRisk(h.as('csp-officer'), { engagementId: opened.engagementId, observations: ['not_a_code'] }))).toBe('invalid_input')
    expect(await code(assessEngagementRisk(h.as('csp-staff'), { engagementId: opened.engagementId }))).toBe('not_permitted')
  })
})

describe('the officer\'s file', () => {
  it('shows the pack\'s controls for the service, the red flags, the risk factors and the reporting path, each with its source', async () => {
    const h = await seededHarness()
    const view = await engagementForOfficer(h.as('csp-officer'), { engagementId: h.seed.engagements.csp.engagementId })
    expect(view.service).toMatchObject({ id: 'formation_agent', source: { requirementId: 'ER-019' } })
    expect(view.controls.map((control) => control.id)).toContain('formation.purpose')
    expect(view.redFlags.groups.flatMap((group) => group.flags).length).toBeGreaterThan(20)
    expect(view.redFlags.recorded.map((item) => item.flagId)).toEqual(['csp.flag.TC-243'])
    expect(view.risk.factors.find((factor) => factor.id === 'csp.red_flags_recorded')).toMatchObject({ officerOnly: true })
    expect(view.reporting.officerRaised.map((route) => route.reportType).sort()).toEqual(['SAR', 'STR'])
    expect(view.reporting.carveOut).toBeNull()
    expect(view.canDecide).toBe(true)

    const audit = await engagementForOfficer(h.as('auditors-officer'), { engagementId: h.seed.engagements.auditors.engagementId })
    expect(audit.reporting.carveOut?.statements.map((item) => item.id)).toContain('secrecy.exemption')
    expect(audit.controls.find((control) => control.id === 'refuse_or_exit')).toMatchObject({ strength: 'must' })
  })

  it('records a control confirmation for the named officer only, and only a control of this service', async () => {
    const h = await seededHarness()
    const id = h.seed.engagements.csp.engagementId
    expect(await code(confirmEngagementControl(h.as('csp-staff'), { engagementId: id, controlId: 'formation.purpose', note: 'Demo' }))).not.toBe('ok')
    expect(await code(confirmEngagementControl(h.as('csp-officer'), { engagementId: id, controlId: 'trust.deed', note: 'Demo' }))).toBe('invalid_input')
    await confirmEngagementControl(h.as('csp-officer'), { engagementId: id, controlId: 'formation.purpose', note: 'Demo note: business plan on file.' })
    const view = await engagementForOfficer(h.as('csp-officer'), { engagementId: id })
    expect(view.controls.find((control) => control.id === 'formation.purpose')?.confirmed).toMatchObject({ note: 'Demo note: business plan on file.' })
  })

  it('lists engagements with their flags and matches for the officer', async () => {
    const h = await seededHarness()
    const list = await engagementsForOfficer(h.as('csp-officer'))
    expect(list.engagements).toHaveLength(1)
    expect(list.engagements[0]).toMatchObject({ redFlags: 1, serviceId: 'formation_agent' })
    expect(list.counts.flagged).toBe(1)
  })

  it('lets the named officer decide and flag a suspicion through the console use-cases, and staff see only the outcome', async () => {
    const h = await seededHarness()
    const id = h.seed.engagements.auditors.engagementId
    const clientId = h.seed.engagements.auditors.clientPartyId
    await flagSuspicion(h.as('auditors-officer'), { reportType: 'SAR', dealId: id, partyId: clientId, reason: 'Demo grounds.' })
    await recordDecision(h.as('auditors-officer'), { subjectType: 'deal', subjectId: id, decision: 'decline', reason: 'Demo reason: declined.' })
    const officer = await engagementForOfficer(h.as('auditors-officer'), { engagementId: id })
    expect(officer.reporting.reports.map((report) => report.type)).toEqual(['SAR'])
    expect(officer.decisions[0]).toMatchObject({ decision: 'decline', reason: 'Demo reason: declined.' })
    const staff = await engagementForStaff(h.as('auditors-staff'), { engagementId: id })
    expect(staff.outcome).toBe('declined')
    expect(JSON.stringify(staff)).not.toMatch(/SAR|Demo grounds|Demo reason|suspici|report/i)
  })
})

describe('the seed', () => {
  it('leaves one engagement per firm, the client checked, and the approved officer able to decide', async () => {
    const h = await seededHarness()
    const csp = await engagementsForStaff(h.as('csp-staff'))
    expect(csp.engagements.map((item) => item.title)).toEqual(['Formation of Demo Harbour Trading LLC'])
    expect(csp.engagements[0]?.checks?.readyForCompliance).toBe(true)
    const audit = await engagementsForStaff(h.as('auditors-staff'))
    expect(audit.engagements[0]).toMatchObject({ serviceId: 'accounts', client: { name: 'Demo Client Nasser' } })
    expect(audit.engagements[0]?.checks?.readyForCompliance).toBe(true)
    for (const org of [CSP, AUDITORS]) expect((await h.host.store.events.verify(org)).ok).toBe(true)
  })
})

describe('the sector copy', () => {
  it('has the same keys for both sectors, and a label for every covered service', async () => {
    const { messages } = await import('../../i18n/messages')
    const keys = (value: unknown, prefix = ''): string[] =>
      typeof value === 'object' && value !== null ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${prefix}${key}.`)) : [prefix]
    const services = (value: Record<string, string>) => Object.keys(value).sort()
    const strip = (list: string[]) => list.filter((key) => !key.startsWith('services.')).sort()
    expect(strip(keys(messages.auditors))).toEqual(strip(keys(messages.csp)))
    const h = await seededHarness()
    expect(services(messages.csp.services)).toEqual((await engagementWorkspace(h.as('csp-staff'))).services.map((s) => s.id).sort())
    expect(services(messages.auditors.services)).toEqual((await engagementWorkspace(h.as('auditors-staff'))).services.map((s) => s.id).sort())
  })
})
