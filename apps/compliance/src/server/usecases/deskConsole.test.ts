import { BRA_DIMENSION_IDS, emptyBra, sha256Hex, verifyInspectionZip, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { deskServiceTargetFor } from '../../config/desk'
import { seededHarness, TEST_BASE_URL, TEST_CLOCK, type Harness } from '../../test/harness'
import { createMemoryGateways } from '../gateways'
import { createLocalHost } from '../local-host'
import { DEMO_ORGS } from '../personas'
import { seedDemo } from '../seed'
import {
  dealForDecision,
  deskClientService,
  deskConsole,
  deskConsoleClient,
  deskMarkReportFiled,
  deskMarkReportReady,
  deskQueue,
  deskRecordDecision,
  deskAssessPartyRisk,
  deskApprovePolicy,
  deskBuyerFilePdf,
  deskDownloadInspectionPack,
  deskExportInspectionPack,
  deskFlagSuspicion,
  deskIssueBuyerFile,
  deskPolicyDocument,
  deskRecordEnhancedCheck,
  deskRecordMatchDecision,
  deskRecordSourceOfWealth,
  deskRecordTrainingCompletion,
  deskRescreenParties,
  deskSaveBusinessRiskDraft,
  deskSaveCourse,
  deskSavePolicyVersion,
  deskShareBuyerFile,
  deskSignOffBusinessRisk,
  deskVerifySourceOfFunds,
  deskWithdrawBuyerFileShare,
  exportInspectionPack,
  inspectionPackForOfficer,
  issueBuyerFile,
  saveBusinessRiskDraft,
  saveCourse,
  savePolicyVersion,
  shareBuyerFile,
  trainingForOfficer,
  deskRunScreening,
  deskServiceView,
  openDeskClient,
  queueForOfficer,
  reportsForOfficer,
  UseCaseError,
} from './index'
import { UNREAD_ENTRY } from '../../test/entry-read'

const DESK = DEMO_ORGS.desk.id
const ESTATES = DEMO_ORGS.estates.id
const REALTY = DEMO_ORGS.realty.id
const FATIMA = 'user-demo-managed-officer'

async function code(promise: Promise<unknown> | (() => Promise<unknown>)): Promise<string> {
  try {
    await (typeof promise === 'function' ? promise() : promise)
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

/** Every event of an organisation, officer-only ones included, read from the bare store. */
async function eventsOf(h: Harness, orgId: string): Promise<EventRecord[]> {
  const caller = { userId: FATIMA, orgId: DESK, role: 'officer' as const, orgType: 'managed_service' as const }
  return (await h.host.store.events.list(caller, orgId)) as EventRecord[]
}

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
  /* Demo Estates names the managed officer. Assign them to Demo Realty as well, without naming them. */
  await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FATIMA, namedAsOfficer: false })
})

describe('opening a client from the desk', () => {
  it('opens a client to its named officer and records it on the desk record, officer-only', async () => {
    expect(await openDeskClient(h.as('managed-officer'), { orgId: ESTATES })).toEqual({ orgId: ESTATES, name: 'Demo Estates' })
    const opened = (await eventsOf(h, DESK)).filter((event) => event.kind === 'desk.console_opened')
    expect(opened).toHaveLength(1)
    expect(opened[0]).toMatchObject({ actor: FATIMA, subjectType: 'client', subjectId: ESTATES, officerOnly: true })
    expect((await eventsOf(h, ESTATES)).some((event) => event.kind.startsWith('desk.'))).toBe(false)
  })

  it('refuses a client the officer only assists at, one they are not assigned to, and anyone who is not a desk officer', async () => {
    expect(await code(openDeskClient(h.as('managed-officer'), { orgId: REALTY }))).toBe('not_permitted')
    expect(await code(openDeskClient(h.as('managed-officer'), { orgId: DEMO_ORGS.developments.id }))).toBe('not_found')
    expect(await code(openDeskClient(h.asUser('user-demo-desk-owner'), { orgId: ESTATES }))).toBe('not_permitted')
    expect(await code(openDeskClient(h.as('officer'), { orgId: ESTATES }))).toBe('not_permitted')
    expect(await code(openDeskClient(h.as('managed-officer', ESTATES), { orgId: ESTATES }))).toBe('not_permitted')
    expect(await code(openDeskClient(h.as('managed-officer'), { orgId: '' }))).toBe('invalid_input')
    expect((await eventsOf(h, DESK)).some((event) => event.kind === 'desk.console_opened')).toBe(false)
  })
})

describe('the client console', () => {
  it('shows the named officer the client queue, its service and the banner facts', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    expect(await deskConsoleClient(ctx)).toEqual({ orgId: ESTATES, name: 'Demo Estates', officerName: 'Fatima Demo' })
    const view = await deskConsole(ctx)
    expect(view.client.name).toBe('Demo Estates')
    expect(view.officerApproved).toBe(true)
    expect(view.queue.map((item) => item.id)).toEqual((await queueForOfficer(ctx)).map((item) => item.id))
    expect(view.service.open).toBe(view.queue.length)
    expect(view.service.target).toEqual({ state: 'not_set' })
    expect(view.service.lastActivityAt).not.toBeNull()
  })

  it('stays closed with no client open, to an officer who only assists, and to everyone outside the desk', async () => {
    expect(await code(deskConsole(h.as('managed-officer')))).toBe('not_found')
    expect(await code(deskConsole(h.as('managed-officer', REALTY)))).toBe('not_permitted')
    expect(await code(deskConsoleClient(h.as('managed-officer', REALTY)))).toBe('not_permitted')
    expect(await code(deskConsole(h.asUser('user-demo-desk-owner', ESTATES)))).toBe('not_permitted')
    for (const persona of ['agent', 'viewer', 'owner', 'officer', 'developer-owner', 'platform-admin'] as const) expect(await code(deskConsole(h.as(persona))), persona).not.toBe('ok')
  })
})

describe('work through the desk', () => {
  it('records a decision as the managed officer, in the client record and on the desk record', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const dealId = h.seed.deals.estates
    const done = await deskRecordDecision(ctx, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason: waiting for the buyer to finish their checks.' })
    expect(done.recorded).toBe(true)

    const decisions = await h.host.store.decisions.list(ESTATES, { subjectId: dealId })
    expect(decisions.at(-1)).toMatchObject({ officerUserId: FATIMA, decision: 'hold' })
    const history = (await dealForDecision(ctx, { dealId })).history
    expect(history[0]?.officer).toEqual({ kind: 'person', name: 'Fatima Demo' })

    const clientEvents = (await eventsOf(h, ESTATES)).filter((event) => event.kind === 'decision.hold_recorded')
    expect(clientEvents.at(-1)).toMatchObject({ actor: FATIMA, subjectId: dealId })
    const deskEvents = (await eventsOf(h, DESK)).filter((event) => event.kind === 'desk.decision_recorded')
    expect(deskEvents).toHaveLength(1)
    expect(deskEvents[0]).toMatchObject({ actor: FATIMA, subjectType: 'client', subjectId: ESTATES, officerOnly: true })

    const activity = (await deskConsole(ctx)).activity
    expect(activity[0]).toMatchObject({ action: 'decision_recorded', officerName: 'Fatima Demo', isYou: true })
  })

  it('marks a report ready and records its filing through the desk, each logged with the officer and the client', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const report = (await queueForOfficer(ctx)).find((item) => item.kind === 'report')
    if (report?.kind !== 'report') throw new Error('The seed should leave a report draft at Demo Estates')
    await deskMarkReportReady(ctx, { reportId: report.reportId })
    await deskMarkReportFiled(ctx, { reportId: report.reportId, goamlReference: 'DEMO-GOAML-REF-1', filedOn: '2026-12-09' })
    const kinds = (await eventsOf(h, DESK)).filter((event) => event.subjectId === ESTATES).map((event) => event.kind)
    expect(kinds).toEqual(expect.arrayContaining(['desk.report_marked_ready', 'desk.report_filed']))
    expect((await deskConsole(ctx)).activity.map((row) => row.action).slice(0, 2)).toEqual(['report_filed', 'report_marked_ready'])
  })

  it('lets an officer who only assists decide nothing, and writes nothing when refused', async () => {
    const ctx = h.as('managed-officer', REALTY)
    const before = (await h.host.store.decisions.list(REALTY)).length
    expect(await code(deskRecordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.deals.highRisk, decision: 'decline', reason: 'Demo reason' }))).toBe('not_permitted')
    expect(await code(deskRecordMatchDecision(ctx, { partyId: h.seed.parties.demoHoldings, listEntryReference: 'X', listEntryHash: UNREAD_ENTRY, decision: 'false_positive', reason: 'Demo reason' }))).toBe('not_permitted')
    expect(await code(deskMarkReportReady(ctx, { reportId: 'any' }))).toBe('not_permitted')
    expect(await code(deskMarkReportFiled(ctx, { reportId: 'any', goamlReference: 'DEMO-1', filedOn: '2026-12-09' }))).toBe('not_permitted')
    expect((await h.host.store.decisions.list(REALTY)).length).toBe(before)
    expect((await eventsOf(h, DESK)).some((event) => event.subjectId === REALTY)).toBe(false)
  })

  it('still runs the decision rules: a refused decision is not logged on the desk', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    expect(await code(deskRecordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.deals.estates, decision: 'proceed', reason: 'Demo reason' }))).toBe('blocked')
    expect((await eventsOf(h, DESK)).some((event) => event.kind === 'desk.decision_recorded')).toBe(false)
  })
})

describe('raising a report through the desk', () => {
  const GROUNDS = 'Demo grounds: the buyer would not say where the deposit came from.'

  it('drafts a report in the client record as the named managed officer, officer-only, and logs it on the desk without the grounds', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const dealId = h.seed.deals.estates
    const before = (await h.host.store.reports.list({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, ESTATES)).length
    const raised = await deskFlagSuspicion(ctx, { reportType: 'STR', dealId, reason: GROUNDS })

    const reports = await h.host.store.reports.list({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, ESTATES)
    expect(reports).toHaveLength(before + 1)
    expect(reports.find((report) => report.id === raised.reportId)).toMatchObject({ type: 'STR', dealId, status: 'draft' })
    expect((await reportsForOfficer(ctx)).drafts.map((report) => report.id)).toContain(raised.reportId)

    const clientEvent = (await eventsOf(h, ESTATES)).filter((event) => event.kind === 'report.draft_created').at(-1)
    expect(clientEvent).toMatchObject({ actor: FATIMA, subjectType: 'report', subjectId: raised.reportId, officerOnly: true })

    const deskEvents = (await eventsOf(h, DESK)).filter((event) => event.kind === 'desk.report_raised')
    expect(deskEvents).toHaveLength(1)
    expect(deskEvents[0]).toMatchObject({ actor: FATIMA, subjectType: 'client', subjectId: ESTATES, officerOnly: true })
    expect(JSON.stringify(deskEvents)).not.toMatch(/deposit|Demo grounds/)
    expect((await deskConsole(ctx)).activity[0]).toMatchObject({ action: 'report_raised', officerName: 'Fatima Demo', isYou: true })
  })

  it('raises one about a party of the client as well', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const party = (await h.host.store.parties.list(ESTATES))[0]
    if (!party) throw new Error('The seed should have a party at Demo Estates')
    const raised = await deskFlagSuspicion(ctx, { reportType: 'SAR', partyId: party.id, reason: GROUNDS })
    expect((await reportsForOfficer(ctx)).drafts.find((report) => report.id === raised.reportId)).toMatchObject({ type: 'SAR' })
  })

  it('refuses an officer who only assists, the desk owner, anyone outside the desk and no client open, and writes nothing on any record', async () => {
    const realtyBefore = (await eventsOf(h, REALTY)).length
    const estatesBefore = (await eventsOf(h, ESTATES)).length
    const deskBefore = (await eventsOf(h, DESK)).length
    const reportsBefore = (await h.host.store.reports.list({ userId: 'review', orgId: REALTY, role: 'officer', orgType: 'brokerage' }, REALTY)).length
    const realtyInput = { reportType: 'STR' as const, dealId: h.seed.deals.highRisk, reason: GROUNDS }
    expect(await code(deskFlagSuspicion(h.as('managed-officer', REALTY), realtyInput))).toBe('not_permitted')
    expect(await code(deskFlagSuspicion(h.as('managed-officer'), realtyInput))).toBe('not_found')
    expect(await code(deskFlagSuspicion(h.as('managed-officer', DEMO_ORGS.developments.id), realtyInput))).toBe('not_found')
    expect(await code(deskFlagSuspicion(h.asUser('user-demo-desk-owner', ESTATES), { ...realtyInput, dealId: h.seed.deals.estates }))).toBe('not_permitted')
    for (const persona of ['officer', 'deputy', 'owner', 'agent', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      expect(await code(deskFlagSuspicion(h.as(persona), realtyInput)), persona).toBe('not_permitted')
    }
    expect((await eventsOf(h, REALTY)).length).toBe(realtyBefore)
    expect((await eventsOf(h, ESTATES)).length).toBe(estatesBefore)
    expect((await eventsOf(h, DESK)).length).toBe(deskBefore)
    expect((await h.host.store.reports.list({ userId: 'review', orgId: REALTY, role: 'officer', orgType: 'brokerage' }, REALTY)).length).toBe(reportsBefore)
  })

  it('reaches no deal or party of another organisation from the client in hand, and checks the input before writing', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const deskBefore = (await eventsOf(h, DESK)).length
    const realtyBefore = (await eventsOf(h, REALTY)).length
    expect(await code(deskFlagSuspicion(ctx, { reportType: 'STR', dealId: h.seed.deals.highRisk, reason: GROUNDS }))).toBe('not_found')
    expect(await code(deskFlagSuspicion(ctx, { reportType: 'STR', partyId: h.seed.parties.demoHoldings, reason: GROUNDS }))).toBe('not_found')
    expect(await code(deskFlagSuspicion(ctx, { reportType: 'STR', reason: GROUNDS }))).toBe('invalid_input')
    expect(await code(deskFlagSuspicion(ctx, { reportType: 'STR', dealId: h.seed.deals.estates, reason: ' ' }))).toBe('invalid_input')
    expect(await code(deskFlagSuspicion(ctx, { reportType: 'REAR' as never, dealId: h.seed.deals.estates, reason: GROUNDS }))).toBe('invalid_input')
    expect((await eventsOf(h, DESK)).length).toBe(deskBefore)
    expect((await eventsOf(h, REALTY)).length).toBe(realtyBefore)
  })
})

describe('the desk activity lines and report material', () => {
  it('shows report lines to the named officer only: an officer who only assists sees the rest and no gap', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const report = (await queueForOfficer(ctx)).find((item) => item.kind === 'report')
    if (report?.kind !== 'report') throw new Error('The seed should leave a report draft at Demo Estates')
    await deskRecordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.deals.estates, decision: 'hold', reason: 'Demo reason: waiting.' })
    const raised = await deskFlagSuspicion(ctx, { reportType: 'STR', dealId: h.seed.deals.estates, reason: 'Demo grounds.' })
    await deskMarkReportReady(ctx, { reportId: raised.reportId })
    await deskMarkReportFiled(ctx, { reportId: raised.reportId, goamlReference: 'DEMO-GOAML-REF-2', filedOn: '2026-12-09' })

    const named = (await deskClientService(h.as('managed-officer'), { orgId: ESTATES })).activity.map((row) => row.action)
    expect(named).toEqual(expect.arrayContaining(['report_raised', 'report_marked_ready', 'report_filed', 'decision_recorded']))

    /* The same officer, now only assisting at Demo Estates: the desk's lines about reports are gone, the rest stay. */
    const [assignment] = await h.host.store.managedAssignments.list(DESK, { clientOrgId: ESTATES, userId: FATIMA })
    if (!assignment) throw new Error('The seed names the managed officer for Demo Estates')
    await h.host.store.managedAssignments.update(DESK, assignment.id, { namedAsOfficer: false })
    const assisting = await deskClientService(h.as('managed-officer'), { orgId: ESTATES })
    expect(assisting.activity.map((row) => row.action)).toEqual(named.filter((action) => !['report_raised', 'report_marked_ready', 'report_filed'].includes(action)))
    expect(assisting.activity.map((row) => row.action)).toContain('decision_recorded')
    const text = JSON.stringify(assisting)
    expect(text).not.toMatch(/report|suspici|filing|STR|SAR|goaml/i)
    expect(text).not.toContain(raised.reportId)
    expect(text).not.toContain(report.reportId)
  })

  it('gives an officer who only assists no time that moves when a report is drafted, made ready or filed', async () => {
    const [assignment] = await h.host.store.managedAssignments.list(DESK, { clientOrgId: ESTATES, userId: FATIMA })
    if (!assignment) throw new Error('The seed names the managed officer for Demo Estates')
    const naming = (named: boolean) => h.host.store.managedAssignments.update(DESK, assignment.id, { namedAsOfficer: named })
    const seen = async () => {
      const one = (await deskClientService(h.as('managed-officer'), { orgId: ESTATES })).service.lastActivityAt
      const row = (await deskServiceView(h.as('managed-officer'))).find((service) => service.orgId === ESTATES)
      return { one, all: row?.lastActivityAt ?? null }
    }

    await naming(false)
    const before = await seen()
    await naming(true)
    const clock = h.now
    h.now = new Date(clock.getTime() + 3 * 60 * 60 * 1000)
    const raised = await deskFlagSuspicion(h.as('managed-officer', ESTATES), { reportType: 'STR', dealId: h.seed.deals.estates, reason: 'Demo grounds.' })
    h.now = new Date(clock.getTime() + 4 * 60 * 60 * 1000)
    await deskMarkReportReady(h.as('managed-officer', ESTATES), { reportId: raised.reportId })
    h.now = new Date(clock.getTime() + 5 * 60 * 60 * 1000)
    await deskMarkReportFiled(h.as('managed-officer', ESTATES), { reportId: raised.reportId, goamlReference: 'DEMO-GOAML-REF-3', filedOn: '2026-12-09' })
    /* The named officer sees the work as the latest activity. */
    expect((await seen()).one).toBe(h.now.toISOString())

    await naming(false)
    expect(await seen()).toEqual(before)
  })
})

describe('preparing work through the desk (reused identities)', () => {
  it('screens and assesses a party at a named client, logged on the desk record with the officer and the client', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const party = (await dealForDecision(ctx, { dealId: h.seed.deals.estates })).partyDetail[0]?.partyId
    if (party === undefined) throw new Error('The seed should leave a party on the Demo Estates deal')
    expect(await deskRunScreening(ctx, { partyId: party })).toMatchObject({ screened: true })
    expect((await deskAssessPartyRisk(ctx, { partyId: party, dealId: null, onboardingChannel: 'face_to_face' })).riskAssessment.subjectId).toBe(party)
    const desk = (await eventsOf(h, DESK)).filter((event) => event.subjectId === ESTATES && event.kind.startsWith('desk.'))
    expect(desk.map((event) => event.kind)).toEqual(expect.arrayContaining(['desk.party_screened', 'desk.risk_assessed']))
    expect(desk.every((event) => event.actor === FATIMA && event.officerOnly)).toBe(true)
    expect((await deskConsole(ctx)).activity.slice(0, 2).map((row) => [row.action, row.officerName])).toEqual([
      ['risk_assessed', 'Fatima Demo'],
      ['party_screened', 'Fatima Demo'],
    ])
  })

  it('refuses an officer who only assists, even with the client written into the session by hand, and the desk owner', async () => {
    const party = h.seed.parties.demoHoldings
    const before = (await eventsOf(h, REALTY)).length
    expect(await code(deskRunScreening(h.as('managed-officer', REALTY), { partyId: party }))).toBe('not_permitted')
    expect(await code(deskAssessPartyRisk(h.as('managed-officer', REALTY), { partyId: party, dealId: null, onboardingChannel: 'face_to_face' }))).toBe('not_permitted')
    expect(await code(deskRunScreening(h.asUser('user-demo-desk-owner', ESTATES), { partyId: party }))).toBe('not_permitted')
    expect(await code(deskRunScreening(h.as('managed-officer'), { partyId: party }))).toBe('not_found')
    expect((await eventsOf(h, REALTY)).length).toBe(before)
    expect((await eventsOf(h, DESK)).some((event) => event.subjectId === REALTY)).toBe(false)
  })
})

/** Access log rows of an organisation for one file, read from the bare store. */
async function accessRows(h: Harness, orgId: string, fileId: string) {
  return h.host.store.accessLog.list(orgId, { fileId })
}

const PERIOD = { from: '2026-11-01', to: '2026-12-09' }

describe('the inspection pack through the desk (M7 in M9)', () => {
  it('lets the named managed officer export and download the client pack, with the same checks, access log rows and officer-only events', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const exported = await deskExportInspectionPack(ctx, { ...PERIOD, scope: 'all' })
    expect(exported.rootHash).toMatch(/^[0-9a-f]{64}$/)

    /* The pack is the client's: its own name, its own deals, none of Demo Realty's. */
    const view = await inspectionPackForOfficer(ctx, { packId: exported.packId })
    expect(view.intact).toBe(true)
    expect(view.index?.organisation.name).toBe('Demo Estates')
    expect(view.index?.exportedBy.name).toBe('Fatima Demo')
    expect(view.index?.deals.every((deal) => deal.community !== 'Creek Vista')).toBe(true)

    const zip = await deskDownloadInspectionPack(ctx, { packId: exported.packId, format: 'zip' })
    expect(sha256Hex(zip.bytes)).toBe(exported.zipSha256)
    expect(await verifyInspectionZip(zip.bytes, { expectedRootHash: exported.rootHash })).toEqual({ ok: true, rootHash: exported.rootHash })
    const pdf = await deskDownloadInspectionPack(ctx, { packId: exported.packId, format: 'pdf' })
    expect(pdf.contentType).toBe('application/pdf')

    /* In the client's record: one export and two downloads, officer-only, by the managed officer, each with an access log row. */
    const client = (await eventsOf(h, ESTATES)).filter((event) => event.kind.startsWith('inspection.'))
    expect(client.map((event) => event.kind)).toEqual(['inspection.exported', 'inspection.downloaded', 'inspection.downloaded'])
    expect(client.every((event) => event.officerOnly && event.actor === FATIMA)).toBe(true)
    expect(await accessRows(h, ESTATES, exported.packId)).toHaveLength(3)

    /* On the desk's record: what was done and the pack id, never its contents. */
    const desk = (await eventsOf(h, DESK)).filter((event) => event.kind.startsWith('desk.inspection_'))
    expect(desk.map((event) => event.kind)).toEqual(['desk.inspection_exported', 'desk.inspection_downloaded', 'desk.inspection_downloaded'])
    expect(desk.every((event) => event.officerOnly && event.actor === FATIMA && event.subjectType === 'client' && event.subjectId === ESTATES)).toBe(true)
    expect(desk.map((event) => event.summary)).toEqual(['Inspection pack exported through the desk', 'Inspection pack downloaded through the desk', 'Inspection pack downloaded through the desk'])
    expect((await deskConsole(ctx)).activity[0]).toMatchObject({ action: 'inspection_downloaded', officerName: 'Fatima Demo' })
  })

  it('refuses a managed officer who is assigned but not named, and writes nothing on either record', async () => {
    const realtyPack = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    const assisting = h.as('managed-officer', REALTY)
    const before = (await eventsOf(h, REALTY)).length
    expect(await code(deskExportInspectionPack(assisting, { ...PERIOD, scope: 'all' }))).toBe('not_permitted')
    expect(await code(deskDownloadInspectionPack(assisting, { packId: realtyPack.packId, format: 'zip' }))).toBe('not_permitted')
    expect(await code(deskDownloadInspectionPack(assisting, { packId: realtyPack.packId, format: 'pdf' }))).toBe('not_permitted')
    /* The desk owner and an officer with no client open get nothing either. */
    expect(await code(deskExportInspectionPack(h.asUser('user-demo-desk-owner', ESTATES), { ...PERIOD, scope: 'all' }))).toBe('not_permitted')
    expect(await code(deskExportInspectionPack(h.as('managed-officer'), { ...PERIOD, scope: 'all' }))).toBe('not_found')
    expect((await eventsOf(h, REALTY)).length).toBe(before)
    expect(await accessRows(h, REALTY, realtyPack.packId)).toHaveLength(1)
    expect((await eventsOf(h, DESK)).some((event) => event.kind.startsWith('desk.inspection_'))).toBe(false)
  })

  it('never crosses organisations: another client pack is not there, whoever asks', async () => {
    const realtyPack = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    const estates = h.as('managed-officer', ESTATES)
    const estatesPack = await deskExportInspectionPack(estates, { ...PERIOD, scope: 'all' })
    const deskBefore = (await eventsOf(h, DESK)).length
    for (const format of ['zip', 'pdf'] as const) {
      expect(await code(deskDownloadInspectionPack(estates, { packId: realtyPack.packId, format }))).toBe('not_found')
    }
    expect(await code(() => inspectionPackForOfficer(estates, { packId: realtyPack.packId }))).toBe('not_found')
    expect(await code(() => inspectionPackForOfficer(h.as('officer'), { packId: estatesPack.packId }))).toBe('not_found')
    /* A refusal writes nothing: no access log row at either organisation, nothing on the desk record. */
    expect(await accessRows(h, REALTY, realtyPack.packId)).toHaveLength(1)
    expect(await accessRows(h, ESTATES, realtyPack.packId)).toHaveLength(0)
    expect((await eventsOf(h, DESK)).length).toBe(deskBefore)
  })
})

describe('the rest of the client console through the desk', () => {
  it('runs the compliance programme for the client, each step in the client record and on the desk record', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const content = emptyBra()
    content.methodology = 'Demo methodology.'
    content.appetite = 'medium'
    content.nationalAssessment = 'Demo reading of the national assessment.'
    for (const id of BRA_DIMENSION_IDS) content.dimensions[id] = { likelihood: 'medium', impact: 'high', evidence: '', controls: 'Demo controls.', controlStrength: 'strong', residual: 'medium', rationale: '' }
    content.overall = 'medium'
    const draft = await deskSaveBusinessRiskDraft(ctx, { content, basedOnRevisionId: null })
    await deskSignOffBusinessRisk(ctx, { revisionId: draft.revisionId, reviewDue: '2027-12-09', seniorManagement: { name: 'Khalid Demo', role: 'Owner', approvedOn: '2026-12-09' } })
    const pdf = new TextEncoder().encode('%PDF-1.4\n% Demo policy\n%%EOF\n')
    const policy = await deskSavePolicyVersion(ctx, { topicId: 'sanctions', title: 'Demo sanctions policy', ownerUserId: 'user-demo-estates-owner', reviewDue: '2027-12-01', document: { contentType: 'application/pdf', bytes: pdf }, basedOnVersionId: null })
    await deskApprovePolicy(ctx, { topicId: 'sanctions', versionId: policy.versionId })
    expect(sha256Hex((await deskPolicyDocument(ctx, { topicId: 'sanctions', version: 1 })).bytes)).toBe(sha256Hex(pdf))
    const { courseId } = await deskSaveCourse(ctx, { courseId: null, title: 'Demo induction', content: ['red_flags'], roles: ['agent'], dueBy: '2027-01-31', repeatMonths: 12 })
    await deskRecordTrainingCompletion(ctx, { courseId, userIds: ['user-demo-estates-agent'], completedOn: '2026-12-08', evidence: 'Attendance sheet DEMO-ATT-1' })
    expect((await trainingForOfficer(ctx)).courses[0]).toMatchObject({ title: 'Demo induction' })

    /* The pack the desk exports now holds the client's programme. */
    const exported = await deskExportInspectionPack(ctx, { ...PERIOD, scope: 'all' })
    expect((await inspectionPackForOfficer(ctx, { packId: exported.packId })).index?.notHeld.map((record) => record.id)).toEqual(['independent_audit'])

    const kinds = (await eventsOf(h, DESK)).filter((event) => event.subjectId === ESTATES).map((event) => event.kind)
    expect(kinds).toEqual(
      expect.arrayContaining(['desk.business_risk_saved', 'desk.business_risk_signed_off', 'desk.policy_saved', 'desk.policy_approved', 'desk.course_saved', 'desk.training_recorded', 'desk.inspection_exported']),
    )
    /* None of it reaches Demo Realty's record, and the work stays in Demo Estates' own. */
    expect((await eventsOf(h, REALTY)).some((event) => event.actor === FATIMA)).toBe(false)
  })

  it('prepares and decides on a party and screens again, logged on the desk record', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const party = (await dealForDecision(ctx, { dealId: h.seed.deals.estates })).partyDetail[0]?.partyId
    if (party === undefined) throw new Error('The seed should leave a party on the Demo Estates deal')
    await deskRecordEnhancedCheck(ctx, { subjectType: 'party', subjectId: party, measure: 'Demo measure', finding: 'Demo finding' })
    await deskRecordSourceOfWealth(ctx, { partyId: party, dealId: h.seed.deals.estates, kind: 'funds', sourceType: 'salary', description: 'Demo salary over ten years.' })
    const wealth = (await h.host.store.sourceOfFunds.list(ESTATES, { partyId: party })).filter((row) => row.kind === 'wealth')
    expect(wealth).toHaveLength(1)
    await deskVerifySourceOfFunds(ctx, { sourceOfFundsId: wealth[0]?.id ?? '', note: 'Demo note: checked against the documents.' })
    await deskRescreenParties(ctx)
    const kinds = (await eventsOf(h, DESK)).filter((event) => event.subjectId === ESTATES).map((event) => event.kind)
    expect(kinds).toEqual(expect.arrayContaining(['desk.enhanced_check_recorded', 'desk.wealth_recorded', 'desk.funds_verified', 'desk.parties_rescreened']))
  })

  it('refuses every new desk action to an officer who only assists, and writes nothing', async () => {
    const ctx = () => h.as('managed-officer', REALTY)
    const party = h.seed.parties.demoHoldings
    const deal = h.seed.deals.highRisk
    const before = (await eventsOf(h, REALTY)).length
    const calls: Record<string, () => Promise<unknown>> = {
      enhanced: () => deskRecordEnhancedCheck(ctx(), { subjectType: 'party', subjectId: party, measure: 'Demo', finding: 'Demo' }),
      wealth: () => deskRecordSourceOfWealth(ctx(), { partyId: party, dealId: deal, sourceType: 'salary', description: 'Demo' }),
      verify: () => deskVerifySourceOfFunds(ctx(), { sourceOfFundsId: 'any', note: 'Demo' }),
      rescreen: () => deskRescreenParties(ctx()),
      issue: () => deskIssueBuyerFile(ctx(), { dealId: deal, partyId: party }),
      share: () => deskShareBuyerFile(ctx(), { fileId: 'any', toOrgId: DEMO_ORGS.developments.id }),
      withdraw: () => deskWithdrawBuyerFileShare(ctx(), { shareId: 'any' }),
      pdf: () => deskBuyerFilePdf(ctx(), { fileId: 'any' }),
      braDraft: () => deskSaveBusinessRiskDraft(ctx(), { content: emptyBra(), basedOnRevisionId: null }),
      braSignOff: () => deskSignOffBusinessRisk(ctx(), { revisionId: 'any', reviewDue: '2027-12-09', seniorManagement: { name: 'Demo', role: 'Owner', approvedOn: '2026-12-09' } }),
      policySave: () => deskSavePolicyVersion(ctx(), { topicId: 'sanctions', title: 'Demo', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', body: 'Demo', basedOnVersionId: null }),
      policyApprove: () => deskApprovePolicy(ctx(), { topicId: 'sanctions', versionId: 'any' }),
      policyDocument: () => deskPolicyDocument(ctx(), { topicId: 'sanctions', version: 1 }),
      course: () => deskSaveCourse(ctx(), { courseId: null, title: 'Demo', content: ['red_flags'], roles: ['agent'], dueBy: null, repeatMonths: null }),
      training: () => deskRecordTrainingCompletion(ctx(), { courseId: 'any', userIds: ['user-demo-agent'], completedOn: '2026-12-08', evidence: 'Demo' }),
    }
    for (const [name, call] of Object.entries(calls)) expect(await code(call), name).toBe('not_permitted')
    expect((await eventsOf(h, REALTY)).length).toBe(before)
    expect((await eventsOf(h, DESK)).some((event) => event.subjectId === REALTY)).toBe(false)
  })
})

describe('no crossing of organisations through the desk', () => {
  it('reaches none of another organisation records by id from the client console, and writes nothing anywhere', async () => {
    /* Demo Realty's own officer makes one of everything the desk could name by id. */
    const realty = h.as('officer')
    const pack = await exportInspectionPack(realty, { ...PERIOD, scope: 'all' })
    const bra = await saveBusinessRiskDraft(realty, { content: emptyBra(), basedOnRevisionId: null })
    const policy = await savePolicyVersion(realty, { topicId: 'sanctions', title: 'Demo Realty policy', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', body: 'Demo policy', basedOnVersionId: null })
    const course = await saveCourse(realty, { courseId: null, title: 'Demo Realty course', content: ['red_flags'], roles: ['agent'], dueBy: null, repeatMonths: null })
    const buyer = (await h.host.store.dealParties.list(REALTY, { dealId: h.seed.deals.cleared, side: 'buyer' }))[0]?.partyId ?? ''
    const file = await issueBuyerFile(realty, { dealId: h.seed.deals.cleared, partyId: buyer })
    const { share } = await shareBuyerFile(realty, { fileId: file.file.id, toOrgId: DEMO_ORGS.developments.id })
    const funds = (await h.host.store.sourceOfFunds.list(REALTY, {}))[0]?.id ?? ''
    expect(funds).not.toBe('')
    const party = h.seed.parties.demoHoldings
    const before = { realty: (await eventsOf(h, REALTY)).length, estates: (await eventsOf(h, ESTATES)).length, desk: (await eventsOf(h, DESK)).length }

    /* The named officer of Demo Estates, in Demo Estates' console, names each of them. */
    const ctx = () => h.as('managed-officer', ESTATES)
    const calls: Record<string, () => Promise<unknown>> = {
      zip: () => deskDownloadInspectionPack(ctx(), { packId: pack.packId, format: 'zip' }),
      pdf: () => deskDownloadInspectionPack(ctx(), { packId: pack.packId, format: 'pdf' }),
      braSignOff: () => deskSignOffBusinessRisk(ctx(), { revisionId: bra.revisionId, reviewDue: '2027-12-09', seniorManagement: { name: 'Demo', role: 'Owner', approvedOn: '2026-12-09' } }),
      policyApprove: () => deskApprovePolicy(ctx(), { topicId: 'sanctions', versionId: policy.versionId }),
      courseEdit: () => deskSaveCourse(ctx(), { courseId: course.courseId, title: 'Demo', content: ['red_flags'], roles: ['agent'], dueBy: null, repeatMonths: null }),
      training: () => deskRecordTrainingCompletion(ctx(), { courseId: course.courseId, userIds: ['user-demo-agent'], completedOn: '2026-12-08', evidence: 'Demo' }),
      filePdf: () => deskBuyerFilePdf(ctx(), { fileId: file.file.id }),
      fileShare: () => deskShareBuyerFile(ctx(), { fileId: file.file.id, toOrgId: DEMO_ORGS.developments.id }),
      shareWithdraw: () => deskWithdrawBuyerFileShare(ctx(), { shareId: share.id }),
      issue: () => deskIssueBuyerFile(ctx(), { dealId: h.seed.deals.cleared, partyId: buyer }),
      enhanced: () => deskRecordEnhancedCheck(ctx(), { subjectType: 'party', subjectId: party, measure: 'Demo', finding: 'Demo' }),
      wealth: () => deskRecordSourceOfWealth(ctx(), { partyId: party, dealId: null, sourceType: 'salary', description: 'Demo' }),
      verify: () => deskVerifySourceOfFunds(ctx(), { sourceOfFundsId: funds, note: 'Demo note' }),
      screen: () => deskRunScreening(ctx(), { partyId: party }),
      risk: () => deskAssessPartyRisk(ctx(), { partyId: party, dealId: null }),
      decision: () => deskRecordDecision(ctx(), { subjectType: 'party', subjectId: party, decision: 'proceed', reason: 'Demo reason' }),
    }
    for (const [name, call] of Object.entries(calls)) expect(['not_found', 'conflict', 'invalid_input'], name).toContain(await code(call))
    expect(await code(deskPolicyDocument(ctx(), { topicId: 'sanctions', version: 1 }))).toBe('not_found')
    expect({ realty: (await eventsOf(h, REALTY)).length, estates: (await eventsOf(h, ESTATES)).length, desk: (await eventsOf(h, DESK)).length }).toEqual(before)
    expect(await accessRows(h, REALTY, pack.packId)).toHaveLength(1)
  })
})

describe('the policy upload through the desk', () => {
  it('reads the form only after the officer is checked as the client named officer', async () => {
    let read = 0
    const form = async () => {
      read += 1
      return { topicId: 'sanctions' as const, title: 'Demo', ownerUserId: 'user-demo-estates-owner', reviewDue: '2027-12-01', body: 'Demo policy', basedOnVersionId: null }
    }
    /* An officer who only assists, the desk owner and an officer with no client open: refused before the body is read. */
    expect(await code(deskSavePolicyVersion(h.as('managed-officer', REALTY), form))).toBe('not_permitted')
    expect(await code(deskSavePolicyVersion(h.asUser('user-demo-desk-owner', ESTATES), form))).toBe('not_permitted')
    expect(await code(deskSavePolicyVersion(h.as('managed-officer'), form))).toBe('not_found')
    expect(read).toBe(0)
    /* The named officer: read once, saved, logged on the desk record. */
    expect(await deskSavePolicyVersion(h.as('managed-officer', ESTATES), form)).toMatchObject({ version: 1 })
    expect(read).toBe(1)
    expect((await eventsOf(h, DESK)).filter((event) => event.kind === 'desk.policy_saved')).toHaveLength(1)
  })
})

describe('the cross-client queue and the service view', () => {
  it('lists items only from clients the officer is named for, ordered by deadline', async () => {
    const queue = await deskQueue(h.as('managed-officer'))
    expect(queue.clientsNamed).toBe(1)
    expect(queue.clientsAssisted).toBe(1)
    expect(queue.items.length).toBeGreaterThan(0)
    expect(queue.items.every((row) => row.clientOrgId === ESTATES)).toBe(true)
    const rank = { without_delay: 0, due: 1, not_confirmed: 2, none: 3 } as const
    const ranks = queue.items.map((row) => rank[row.item.deadline.kind])
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
  })

  it('gives queue counts for named clients only, and says the target is not set', async () => {
    const rows = await deskServiceView(h.as('managed-officer'))
    expect(rows.map((row) => row.name)).toEqual(['Demo Estates', 'Demo Realty'])
    const [estates, realty] = rows
    expect(estates).toMatchObject({ namedAsOfficer: true, target: { state: 'not_set' } })
    expect(estates?.open).toBeGreaterThan(0)
    expect(realty).toMatchObject({ namedAsOfficer: false, open: null, overdue: null, urgent: null, notConfirmed: null, target: { state: 'not_set' } })
    expect(realty?.lastActivityAt).not.toBeNull()
    expect(await code(deskServiceView(h.asUser('user-demo-desk-owner')))).toBe('not_permitted')
    expect(await code(deskServiceView(h.as('managed-officer', ESTATES)))).toBe('not_permitted')
  })

  it('shows one client service with the desk activity, and nothing for a client not assigned', async () => {
    await openDeskClient(h.as('managed-officer'), { orgId: ESTATES })
    const view = await deskClientService(h.as('managed-officer'), { orgId: ESTATES })
    expect(view.service.name).toBe('Demo Estates')
    expect(view.activity[0]).toMatchObject({ action: 'console_opened', officerName: 'Fatima Demo' })
    expect(await code(deskClientService(h.as('managed-officer'), { orgId: DEMO_ORGS.developments.id }))).toBe('not_found')
  })

  it('reads targets from config: none until the owner sets one, and only sensible numbers', () => {
    expect(deskServiceTargetFor(ESTATES)).toBeNull()
    expect(deskServiceTargetFor(ESTATES, { [ESTATES]: { openItemBusinessDays: 3 } })).toEqual({ openItemBusinessDays: 3 })
    expect(deskServiceTargetFor(ESTATES, { [ESTATES]: null })).toBeNull()
    expect(deskServiceTargetFor('toString', {})).toBeNull()
    expect(() => deskServiceTargetFor(ESTATES, { [ESTATES]: { openItemBusinessDays: 0 } })).toThrow(RangeError)
  })
})

describe('no tipping off', () => {
  it('keeps desk events off the client record and away from people outside compliance', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    await deskRecordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.deals.estates, decision: 'hold', reason: 'Demo reason: waiting.' })
    const agent = h.asUser('user-demo-estates-agent')
    const seen = (await agent.store.events.list(agent.caller as never, ESTATES)) as EventRecord[]
    expect(seen.some((event) => event.kind.startsWith('desk.') || event.kind === 'decision.hold_recorded')).toBe(false)
    expect(await agent.store.events.list(agent.caller as never, DESK)).toEqual([])
  })
})

describe('the desk demo seed', () => {
  it('assigns the managed officer to Demo Realty without naming them, and gives the Demo Estates buyer an uploaded statement, only when asked', async () => {
    const host = await createLocalHost()
    await seedDemo(host, { clock: TEST_CLOCK, gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL, deskDemo: true })
    const rows = await host.store.managedAssignments.list(DESK, { userId: FATIMA })
    expect(rows.map((row) => [row.clientOrgId, row.namedAsOfficer]).sort()).toEqual([
      [ESTATES, true],
      [REALTY, false],
    ])
    /* The Demo Estates buyer has uploaded a statement through their link, for the desk's document read. */
    const funds = await host.store.sourceOfFunds.list(ESTATES)
    expect(funds.some((row) => row.documentPaths.some((path) => path.startsWith(`uploads/${ESTATES}/`) && path.endsWith('.pdf')))).toBe(true)
    /* They submit their link, and their agent runs the screening, so the desk shows a screened buyer with a Demo name. */
    const [buyer, ...others] = await host.store.parties.list(ESTATES)
    expect(others).toEqual([])
    expect(buyer).toMatchObject({ displayName: expect.stringContaining('Demo'), status: 'submitted' })
    const links = await host.store.links.list(ESTATES, { partyId: buyer?.id ?? '' })
    expect(links.map((link) => link.usedAt !== null)).toEqual([true])
    expect((await host.store.screenings.list(ESTATES, { partyId: buyer?.id ?? '' })).length).toBeGreaterThan(0)
    const plain = await seededHarness()
    expect((await plain.host.store.managedAssignments.list(DESK, { userId: FATIMA })).map((row) => row.clientOrgId)).toEqual([ESTATES])
    expect(await plain.host.store.sourceOfFunds.list(ESTATES)).toEqual([])
  })
})

describe('legal holds through the desk (hardening)', () => {
  it('the named desk officer places and releases a hold, with the console gates and officer-only lines on both records', async () => {
    const { deskPlaceLegalHold, deskReleaseLegalHold, deskClientService, retentionForOfficer } = await import('./index')
    const ctx = h.as('managed-officer', ESTATES)
    const [deal] = await h.host.store.deals.list(ESTATES)
    if (deal === undefined) throw new Error('Demo Estates has no deal')
    const reason = 'Demo hold while a regulator query is open'
    const placed = await deskPlaceLegalHold(ctx, { subjectType: 'deal', subjectId: deal.id, reason })
    expect((await retentionForOfficer(ctx, { subjectType: 'deal', subjectId: deal.id })).holds.filter((hold) => hold.releasedAt === null).map((hold) => hold.id)).toEqual([placed.holdId])
    /* One live hold per record, as on the console. */
    expect(await code(deskPlaceLegalHold(ctx, { subjectType: 'deal', subjectId: deal.id, reason }))).toBe('conflict')
    const client = (await eventsOf(h, ESTATES)).filter((event) => event.kind.startsWith('legal_hold.'))
    expect(client.map((event) => [event.kind, event.officerOnly, event.actor])).toEqual([['legal_hold.placed', true, FATIMA]])
    const desk = (await eventsOf(h, DESK)).filter((event) => event.kind.startsWith('desk.legal_hold_'))
    expect(desk.map((event) => [event.kind, event.officerOnly, event.subjectId])).toEqual([['desk.legal_hold_placed', true, ESTATES]])
    /* The desk's record never holds the reason. */
    expect(JSON.stringify(desk)).not.toContain('regulator')
    await deskReleaseLegalHold(ctx, { holdId: placed.holdId, reason: 'Demo query closed' })
    expect(await code(deskReleaseLegalHold(ctx, { holdId: placed.holdId, reason: 'Demo again' }))).toBe('conflict')
    expect((await eventsOf(h, DESK)).filter((event) => event.kind === 'desk.legal_hold_released')).toHaveLength(1)
    /* The named officer sees the lines; one who only assists would not: they are kept with the report lines. */
    const named = (await deskClientService(h.as('managed-officer'), { orgId: ESTATES })).activity.map((row) => row.action)
    expect(named).toContain('legal_hold_placed')
    const { DESK_REPORT_ACTIONS } = await import('./deskConsole')
    expect(DESK_REPORT_ACTIONS.has('legal_hold_placed') && DESK_REPORT_ACTIONS.has('legal_hold_released')).toBe(true)
  })

  it('refuses an officer who only assists, the desk owner and a client not open, and writes nothing on either record', async () => {
    const { deskPlaceLegalHold, deskReleaseLegalHold, placeLegalHold } = await import('./index')
    const [deal] = await h.host.store.deals.list(REALTY)
    if (deal === undefined) throw new Error('Demo Realty has no deal')
    const realtyBefore = (await eventsOf(h, REALTY)).length
    const deskBefore = (await eventsOf(h, DESK)).length
    expect(await code(deskPlaceLegalHold(h.as('managed-officer', REALTY), { subjectType: 'deal', subjectId: deal.id, reason: 'Demo' }))).toBe('not_permitted')
    expect(await code(deskPlaceLegalHold(h.asUser('user-demo-desk-owner', ESTATES), { subjectType: 'deal', subjectId: deal.id, reason: 'Demo' }))).toBe('not_permitted')
    expect(await code(deskPlaceLegalHold(h.as('managed-officer'), { subjectType: 'deal', subjectId: deal.id, reason: 'Demo' }))).toBe('not_found')
    const { hold } = await placeLegalHold(h.as('officer'), { subjectType: 'deal', subjectId: deal.id, reason: 'Demo hold by the brokerage officer' })
    expect(await code(deskReleaseLegalHold(h.as('managed-officer', REALTY), { holdId: hold.id, reason: 'Demo' }))).toBe('not_permitted')
    /* A hold of another client is not found from Demo Estates. */
    expect(await code(deskReleaseLegalHold(h.as('managed-officer', ESTATES), { holdId: hold.id, reason: 'Demo' }))).toBe('not_found')
    expect((await eventsOf(h, REALTY)).length).toBe(realtyBefore + 1)
    expect((await eventsOf(h, DESK)).length).toBe(deskBefore)
  })
})

describe('the identity provider panel through the desk', () => {
  it('runs the console use-cases behind the desk gate, and leaves no desk line when the console use-case refuses', async () => {
    const { deskCopyProviderDocuments, deskRetryOwnerLinks, deskProviderDocument } = await import('./index')
    const [party] = await h.host.store.parties.list(ESTATES)
    if (party === undefined) throw new Error('Demo Estates has no party')
    const deskBefore = (await eventsOf(h, DESK)).length
    const ctx = () => h.as('managed-officer', ESTATES)
    /* The named officer reaches the console's own checks: no report by that id, no provider check to link, no such copy. */
    expect(await code(deskCopyProviderDocuments(ctx(), { partyId: party.id, reportId: 'DEMO-NO-REPORT' }))).toBe('not_found')
    expect(await code(deskRetryOwnerLinks(ctx(), { partyId: party.id }))).toBe('blocked')
    expect(await code(deskProviderDocument(ctx(), { partyId: party.id, sha256: '0'.repeat(64) }))).toBe('not_found')
    /* A refusal takes the desk's line back with it. */
    expect((await eventsOf(h, DESK)).length).toBe(deskBefore)
  })

  it('refuses an officer who only assists, the desk owner and a client not open', async () => {
    const { deskCopyProviderDocuments, deskRetryOwnerLinks, deskProviderDocument } = await import('./index')
    const [party] = await h.host.store.parties.list(REALTY)
    if (party === undefined) throw new Error('Demo Realty has no party')
    const sha256 = '0'.repeat(64)
    for (const [who, ctx, expected] of [
      ['assisting officer', () => h.as('managed-officer', REALTY), 'not_permitted'],
      ['desk owner', () => h.asUser('user-demo-desk-owner', ESTATES), 'not_permitted'],
      ['no client open', () => h.as('managed-officer'), 'not_found'],
    ] as const) {
      expect(await code(deskCopyProviderDocuments(ctx(), { partyId: party.id, reportId: 'DEMO-NO-REPORT' })), who).toBe(expected)
      expect(await code(deskRetryOwnerLinks(ctx(), { partyId: party.id })), who).toBe(expected)
      expect(await code(deskProviderDocument(ctx(), { partyId: party.id, sha256 })), who).toBe(expected)
    }
  })

  it('keeps the provider document lines with the report lines, and names them in the activity words', async () => {
    const { DESK_REPORT_ACTIONS, DESK_ACTIONS } = await import('./deskConsole')
    expect(DESK_REPORT_ACTIONS.has('provider_documents_copied') && DESK_REPORT_ACTIONS.has('provider_document_read')).toBe(true)
    expect(DESK_REPORT_ACTIONS.has('owner_links_retried')).toBe(false)
    const words = (await import('../../messages/en/desk.json')).default.activity as Record<string, string>
    for (const action of Object.keys(DESK_ACTIONS)) expect(words[action], action).toBeTruthy()
  })
})
