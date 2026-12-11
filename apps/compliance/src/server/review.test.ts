/**
 * Tests written by the independent review of the foundation. Each one pins a
 * defect that was found and fixed, so it cannot come back unnoticed.
 */
import { createSlidingWindowRateLimiter, sha256Hex, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { buildApiCtx } from './api/ctx'
import { DEMO_ORGS } from './personas'
import {
  emergencyAccessForOfficer,
  emergencyForPlatform,
  emergencyRecordForPlatform,
  platformOrganisation,
  requestEmergencyAccess,
  apiAddParty,
  apiCreateDeal,
  apiGetDeal,
  apiGetParty,
  apiListDeals,
  apiRecordPayment,
  dealerCustomerForSales,
  dealerCustomersForSales,
  dealerSaleForSales,
  dealerSalesHome,
  engagementForStaff,
  engagementsForStaff,
  engagementWorkspace,
  reuseOfferForLink,
  addOwner,
  addParty,
  applyVerificationResult,
  assessPartyRisk,
  clientsForDesk,
  completePartyLink,
  createDeal,
  brokersForDeveloper,
  dealFileForAgent,
  dealListForAgent,
  dealsForAgent,
  dealStatusForAgent,
  developerSettings,
  partiesForAgent,
  partyForAgent,
  projectsForDeveloper,
  sharedFileForDeveloper,
  flagSuspicion,
  issueBuyerFile,
  issuePartyLink,
  markReportFiled,
  markReportReady,
  openPartyLink,
  linkFlowView,
  partyLinkView,
  queueForOfficer,
  recomputeRetention,
  recordConsent,
  recordDecision,
  recordEnhancedCheck,
  recordMatchDecision,
  recordPayment,
  recordRetentionEvent,
  runScreening,
  shareBuyerFile,
  sharedFilesForDeveloper,
  startVerification,
  submitSourceOfFunds,
  uploadPartyDocument,
  deskApprovePolicy,
  deskBuyerFilePdf,
  deskDownloadInspectionPack,
  deskExportInspectionPack,
  deskFlagSuspicion,
  deskPartyDocument,
  deskClientService,
  deskPolicyDocument,
  deskRecordEnhancedCheck,
  deskRecordTrainingCompletion,
  deskRescreenParties,
  deskSaveBusinessRiskDraft,
  deskSavePolicyVersion,
  deskVerifySourceOfFunds,
  exportInspectionPack,
  UPLOAD_MAX_BYTES,
  UseCaseError,
  verifySourceOfFunds,
  type Ctx,
} from './usecases'

const REALTY = DEMO_ORGS.realty.id
const ESTATES = DEMO_ORGS.estates.id
const DESK = DEMO_ORGS.desk.id
let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function code(work: () => Promise<unknown> | unknown): Promise<string> {
  try {
    await work()
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'no error'
}

const reportsOf = (ctx: Ctx, where?: object) => ctx.store.reports.list(ctx.caller as never, ctx.orgId, where)
const pdf = (text: string): Uint8Array => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n`)

async function freshDeal(persona: 'agent' | 'agent-2' = 'agent', kind: 'individual' | 'company' = 'individual') {
  const { deal } = await createDeal(h.as(persona), { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '9', tenure: 'freehold', priceAed: 900_000 })
  const { party } = await addParty(h.as(persona), { dealId: deal.id, side: 'buyer', kind, displayName: kind === 'company' ? 'Demo Review Ltd' : 'Demo Buyer Review', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const link = await issuePartyLink(h.as(persona), { partyId: party.id, dealId: deal.id })
  return { deal, party, link }
}

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'review' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

/** Every use-case that changes something, called by one actor against Demo Realty records. */
function everyWrite(ctx: Ctx, ids: { dealId: string; partyId: string; reportId: string; listEntryReference: string; listEntryHash: string; fundsId: string }) {
  return {
    recordDecision: () => recordDecision(ctx, { subjectType: 'deal', subjectId: ids.dealId, decision: 'proceed', reason: 'x' }),
    recordDecisionParty: () => recordDecision(ctx, { subjectType: 'party', subjectId: ids.partyId, decision: 'proceed', reason: 'x' }),
    recordDecisionDecline: () => recordDecision(ctx, { subjectType: 'deal', subjectId: ids.dealId, decision: 'decline', reason: 'x' }),
    recordMatchDecision: () => recordMatchDecision(ctx, { partyId: ids.partyId, listEntryReference: ids.listEntryReference, listEntryHash: ids.listEntryHash, decision: 'false_positive', reason: 'x' }),
    flagSuspicion: () => flagSuspicion(ctx, { reportType: 'STR', dealId: ids.dealId, reason: 'x' }),
    markReportReady: () => markReportReady(ctx, { reportId: ids.reportId }),
    markReportFiled: () => markReportFiled(ctx, { reportId: ids.reportId, goamlReference: 'DEMO-REF-1', filedOn: '2026-12-09' }),
    verifySourceOfFunds: () => verifySourceOfFunds(ctx, { sourceOfFundsId: ids.fundsId, note: 'x' }),
    recordEnhancedCheck: () => recordEnhancedCheck(ctx, { subjectType: 'party', subjectId: ids.partyId, measure: 'x', finding: 'x' }),
    assessPartyRisk: () => assessPartyRisk(ctx, { partyId: ids.partyId }),
    issueBuyerFile: () => issueBuyerFile(ctx, { dealId: ids.dealId, partyId: ids.partyId }),
  }
}

async function palmCourtIds() {
  const officer = h.as('officer')
  const partyId = h.seed.parties.palmCourtBuyer
  const match = (await officer.store.screenings.list(REALTY, { partyId })).flatMap((row) => row.matches)[0]
  const [report] = await reportsOf(officer, { dealId: h.seed.deals.creekVista })
  const { deal, party, link } = await freshDeal('agent')
  const funds = await submitSourceOfFunds(await open(link.token), { partyId: party.id, dealId: deal.id, sourceType: 'savings', description: 'Demo' })
  if (!match || !report) throw new Error('The seed should have a match on Palm Court and a draft on Creek Vista')
  return { dealId: h.seed.deals.palmCourt, partyId, reportId: report.id, listEntryReference: match.listEntryRef, listEntryHash: match.listEntryHash, fundsId: funds.sourceOfFunds.id }
}

/** A snapshot of everything that records a human decision. */
async function decided() {
  const officer = h.as('officer')
  return JSON.stringify({
    decisions: await h.host.store.decisions.list(REALTY),
    matchDecisions: await h.host.store.matchDecisions.list(REALTY),
    reports: await reportsOf(officer),
    filings: await officer.store.reportFilings.list(officer.caller as never, REALTY),
    statuses: [...(await h.host.store.deals.list(REALTY)), ...(await h.host.store.parties.list(REALTY))].map((row) => [row.id, row.status]),
    funds: (await h.host.store.sourceOfFunds.list(REALTY)).map((row) => [row.id, row.verifiedBy]),
  })
}

describe('ground rule 1: only a named officer decides', () => {
  it('refuses every deciding use-case to everyone who is not an officer or deputy, and changes nothing', async () => {
    const ids = await palmCourtIds()
    const { link } = await freshDeal('agent')
    const before = await decided()
    const actors: Record<string, Ctx> = {
      agent: h.as('agent'),
      'agent-2': h.as('agent-2'),
      viewer: h.as('viewer'),
      owner: h.as('owner'),
      'developer-owner': h.as('developer-owner'),
      'platform-admin': h.as('platform-admin'),
      'managed officer with no assignment': h.as('managed-officer', REALTY),
      link: await open(link.token),
      system: h.asSystem(REALTY, 'webhook:sumsub'),
    }
    for (const [name, ctx] of Object.entries(actors)) {
      for (const [useCase, call] of Object.entries(everyWrite(ctx, ids))) {
        const answer = await code(call)
        expect(['not_permitted', 'not_found'], `${name} ${useCase}: ${answer}`).toContain(answer)
      }
    }
    expect(await decided()).toBe(before)
  })

  it('refuses the store itself when someone sets a deal or party to cleared or declined without a decision', async () => {
    const { deal, party, link } = await freshDeal('agent')
    for (const ctx of [h.as('agent'), h.as('owner'), h.as('officer'), await open(link.token), h.asSystem(REALTY)]) {
      for (const status of ['cleared', 'declined']) {
        expect(await code(() => ctx.store.deals.update(REALTY, deal.id, { status })), `deal ${status}`).toBe('OrgAccessError')
        expect(await code(() => ctx.store.parties.update(REALTY, party.id, { status })), `party ${status}`).toBe('OrgAccessError')
      }
      expect(await code(() => ctx.store.deals.insert(REALTY, { ...deal, id: 'x-deal', status: 'cleared' } as never))).toBe('OrgAccessError')
      expect(await code(() => ctx.store.parties.insert(REALTY, { ...party, id: 'x-party', status: 'cleared' } as never))).toBe('OrgAccessError')
    }
    expect((await h.host.store.deals.get(REALTY, deal.id))?.status).toBe('open')
    /* With a recorded decision the same write goes through, and only in the direction the decision went. */
    await recordDecision(h.as('officer'), { subjectType: 'deal', subjectId: deal.id, decision: 'decline', reason: 'Demo reason' })
    expect((await h.host.store.deals.get(REALTY, deal.id))?.status).toBe('declined')
    expect(await code(() => h.as('officer').store.deals.update(REALTY, deal.id, { status: 'cleared' }))).toBe('OrgAccessError')
  })

  it('does not let a party who submits late overwrite the status an officer decided', async () => {
    const { party, link } = await freshDeal('agent')
    await recordDecision(h.as('officer'), { subjectType: 'party', subjectId: party.id, decision: 'exit_relationship', reason: 'Demo reason' })
    await completePartyLink(await open(link.token))
    expect((await h.host.store.parties.get(REALTY, party.id))?.status).toBe('declined')
  })

  it('lets a managed officer decide only for a client that names them as its officer', async () => {
    const ids = await palmCourtIds()
    /* Assigned to Demo Realty, but not named as its officer: may read, may not decide. */
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: 'user-demo-managed-officer', namedAsOfficer: false })
    const before = await decided()
    const ctx = () => h.as('managed-officer', REALTY)
    expect((await queueForOfficer(ctx())).length).toBeGreaterThan(0)
    const calls = everyWrite(ctx(), ids)
    for (const name of ['recordDecision', 'recordDecisionParty', 'recordDecisionDecline', 'recordMatchDecision', 'flagSuspicion', 'markReportReady', 'markReportFiled', 'verifySourceOfFunds'] as const) {
      expect(await code(calls[name]), name).toBe('not_permitted')
    }
    expect(await decided()).toBe(before)
    /* Named for Demo Estates, the same person can. */
    const estates = h.as('managed-officer', ESTATES)
    expect(await code(() => flagSuspicion(estates, { reportType: 'SAR', dealId: h.seed.deals.estates, reason: 'Demo grounds' }))).toBe('no error')
  })

  it('never files a report from a payment, a webhook or a screening: only markReportFiled does', async () => {
    const officer = h.as('officer')
    await recordPayment(h.as('agent'), { dealId: h.seed.deals.creekVista, method: 'cash', amountAed: 70_000 })
    await runScreening(h.as('agent'), { partyId: h.seed.parties.creekVistaBuyer })
    expect((await reportsOf(officer)).every((report) => report.status !== 'filed' && report.filedBy === null)).toBe(true)
    expect(await officer.store.reportFilings.list(officer.caller as never, REALTY)).toEqual([])
  })
})

describe('context and organisation isolation', () => {
  it('refuses to build a context for another organisation unless the person is from the managed service', async () => {
    for (const persona of ['officer', 'owner', 'agent', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      expect(await code(() => h.as(persona, ESTATES)), persona).toBe('not_permitted')
    }
    expect(await code(() => h.as('managed-officer', ESTATES))).toBe('no error')
  })

  it('answers not_found for every Demo Estates id a Demo Realty person swaps in, and the other way round', async () => {
    const estatesDeal = h.seed.deals.estates
    const [estatesParty] = await h.host.store.parties.list(ESTATES)
    const [estatesReport] = await reportsOf(h.as('managed-officer', ESTATES))
    if (!estatesParty || !estatesReport) throw new Error('Demo Estates should have a party and a draft')
    for (const persona of ['agent', 'officer', 'owner', 'viewer'] as const) {
      const ctx = () => h.as(persona)
      const calls: Record<string, () => Promise<unknown>> = {
        dealStatusForAgent: () => dealStatusForAgent(ctx(), { dealId: estatesDeal }),
        addParty: () => addParty(ctx(), { dealId: estatesDeal, side: 'buyer', kind: 'individual', displayName: 'Demo X' }),
        issuePartyLink: () => issuePartyLink(ctx(), { partyId: estatesParty.id }),
        recordPayment: () => recordPayment(ctx(), { dealId: estatesDeal, method: 'cash', amountAed: 1 }),
        runScreening: () => runScreening(ctx(), { partyId: estatesParty.id }),
        startVerification: () => startVerification(ctx(), { partyId: estatesParty.id }),
        addOwner: () => addOwner(ctx(), { parentPartyId: estatesParty.id, kind: 'individual', displayName: 'Demo X' }),
        submitSourceOfFunds: () => submitSourceOfFunds(ctx(), { partyId: estatesParty.id, sourceType: 'savings', description: 'x' }),
        recordDecision: () => recordDecision(ctx(), { subjectType: 'deal', subjectId: estatesDeal, decision: 'decline', reason: 'x' }),
        flagSuspicion: () => flagSuspicion(ctx(), { reportType: 'STR', dealId: estatesDeal, reason: 'x' }),
        markReportReady: () => markReportReady(ctx(), { reportId: estatesReport.id }),
        markReportFiled: () => markReportFiled(ctx(), { reportId: estatesReport.id, goamlReference: 'DEMO-1', filedOn: '2026-12-09' }),
        assessPartyRisk: () => assessPartyRisk(ctx(), { partyId: estatesParty.id }),
        recordEnhancedCheck: () => recordEnhancedCheck(ctx(), { subjectType: 'deal', subjectId: estatesDeal, measure: 'x', finding: 'x' }),
        issueBuyerFile: () => issueBuyerFile(ctx(), { dealId: estatesDeal, partyId: estatesParty.id }),
      }
      for (const [name, call] of Object.entries(calls)) {
        expect(['not_found', 'not_permitted'], `${persona} ${name}`).toContain(await code(call))
      }
      expect(JSON.stringify(await dealsForAgent(ctx()))).not.toContain('Demo Bay')
    }
    const estates = h.asUser('user-demo-estates-agent')
    expect(await code(() => dealStatusForAgent(estates, { dealId: h.seed.deals.creekVista }))).toBe('not_found')
    expect(await code(() => recordPayment(estates, { dealId: h.seed.deals.creekVista, method: 'cash', amountAed: 1 }))).toBe('not_found')
    expect(JSON.stringify(await dealsForAgent(estates))).not.toMatch(/Creek Vista|Marina Gate/)
  })

  it('refuses a payer who is not on the deal and an agent id that is not a member', async () => {
    const { deal } = await freshDeal('agent')
    expect(await code(() => recordPayment(h.as('agent'), { dealId: deal.id, payerPartyId: h.seed.parties.palmCourtBuyer, method: 'cash', amountAed: 10 }))).toBe('invalid_input')
    expect(await code(() => createDeal(h.as('officer'), { type: 'sale', emirate: 'Dubai', community: 'Demo', unit: '1', agentUserId: 'user-demo-estates-agent' }))).toBe('invalid_input')
  })

  it('shares a buyer file with a developer organisation only', async () => {
    const officer = h.as('officer')
    const file = (await officer.store.files.list(REALTY))[0]
    if (!file) throw new Error('The seed should have issued a file')
    expect(await code(() => shareBuyerFile(officer, { fileId: file.id, toOrgId: ESTATES }))).toBe('invalid_input')
    expect(await code(() => shareBuyerFile(officer, { fileId: file.id, toOrgId: 'org-no-such' }))).toBe('invalid_input')
  })

  it('shows the desk to its owner without the officer queue, in place of failing', async () => {
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: ESTATES, userId: 'user-demo-desk-owner', namedAsOfficer: false })
    const clients = await clientsForDesk(h.asUser('user-demo-desk-owner'))
    expect(clients).toEqual([expect.objectContaining({ orgId: ESTATES, waiting: null, urgent: null })])
  })

  it('opens the rest of the desk client console (M9) to the client named officer only, and a pack never crosses organisations', async () => {
    /* Demo Estates names the managed officer; Demo Realty only has them assist. */
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: 'user-demo-managed-officer', namedAsOfficer: false })
    const realtyPack = await exportInspectionPack(h.as('officer'), { from: '2026-11-01', to: '2026-12-09', scope: 'all' })
    const party = h.seed.parties.palmCourtBuyer
    const everyDeskCall = (ctx: Ctx): Record<string, () => Promise<unknown>> => ({
      export: () => deskExportInspectionPack(ctx, { from: '2026-11-01', to: '2026-12-09', scope: 'all' }),
      zip: () => deskDownloadInspectionPack(ctx, { packId: realtyPack.packId, format: 'zip' }),
      pdf: () => deskDownloadInspectionPack(ctx, { packId: realtyPack.packId, format: 'pdf' }),
      enhanced: () => deskRecordEnhancedCheck(ctx, { subjectType: 'party', subjectId: party, measure: 'x', finding: 'x' }),
      verify: () => deskVerifySourceOfFunds(ctx, { sourceOfFundsId: 'any', note: 'x' }),
      rescreen: () => deskRescreenParties(ctx),
      file: () => deskBuyerFilePdf(ctx, { fileId: 'any' }),
      bra: () => deskSaveBusinessRiskDraft(ctx, { content: {} as never, basedOnRevisionId: null }),
      policy: () => deskSavePolicyVersion(ctx, { topicId: 'sanctions', title: 'x', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', body: 'x', basedOnVersionId: null }),
      approve: () => deskApprovePolicy(ctx, { topicId: 'sanctions', versionId: 'any' }),
      document: () => deskPolicyDocument(ctx, { topicId: 'sanctions', version: 1 }),
      training: () => deskRecordTrainingCompletion(ctx, { courseId: 'any', userIds: ['user-demo-agent'], completedOn: '2026-12-08', evidence: 'x' }),
      raise: () => deskFlagSuspicion(ctx, { reportType: 'STR', dealId: h.seed.deals.highRisk, reason: 'Demo refusal sweep grounds' }),
      upload: () => deskPartyDocument(ctx, { partyId: party, sha256: 'a'.repeat(64) }),
    })
    const before = { realty: (await h.host.store.events.list({ userId: 'review', orgId: REALTY, role: 'officer', orgType: 'brokerage' }, REALTY)).length, access: (await h.host.store.accessLog.list(REALTY)).length }
    const people: Record<string, Ctx> = {
      'Demo Realty officer': h.as('officer'),
      'Demo Realty deputy': h.as('deputy'),
      'Demo Realty owner': h.as('owner'),
      'Demo Realty agent': h.as('agent'),
      'Demo Realty viewer': h.as('viewer'),
      developer: h.as('developer-owner'),
      'managed officer, assisting only': h.as('managed-officer', REALTY),
      'managed officer, no client open': h.as('managed-officer'),
      'desk owner': h.asUser('user-demo-desk-owner'),
    }
    for (const [who, ctx] of Object.entries(people)) {
      for (const [name, call] of Object.entries(everyDeskCall(ctx))) expect(await code(call), `${who} ${name}`).toMatch(/not_permitted|not_found/)
    }
    /* The managed officer named at Demo Estates cannot reach Demo Realty's pack from there either. */
    const named = everyDeskCall(h.as('managed-officer', ESTATES))
    for (const name of ['zip', 'pdf'] as const) expect(await code(named[name] as () => Promise<unknown>), name).toBe('not_found')
    expect((await h.host.store.events.list({ userId: 'review', orgId: REALTY, role: 'officer', orgType: 'brokerage' }, REALTY)).length).toBe(before.realty)
    expect((await h.host.store.accessLog.list(REALTY)).length).toBe(before.access)
    const realtyReports = await reportsOf(h.as('officer'))
    expect(realtyReports.length).toBeGreaterThan(0)
    expect(realtyReports.filter((report) => JSON.stringify(report).includes('Demo refusal sweep grounds'))).toEqual([])
  })
})

describe('party links', () => {
  it('does not let a link holder mint a new link for themselves, or send one to an address of their choice', async () => {
    const { party, deal, link } = await freshDeal('agent')
    const before = (await h.host.store.links.list(REALTY)).length
    const sent = (await h.gateways.email.list()).length
    expect(await code(async () => issuePartyLink(await open(link.token), { partyId: party.id, dealId: deal.id, ttlHours: 24 * 14, email: 'someone@example.test' }))).toBe('not_permitted')
    expect(await code(() => issuePartyLink(h.asSystem(REALTY), { partyId: party.id }))).toBe('not_permitted')
    expect((await h.host.store.links.list(REALTY)).length).toBe(before)
    expect((await h.gateways.email.list()).length).toBe(sent)
  })

  it('takes a consent only from the party it is about, never from the company above them', async () => {
    const { party, deal, link } = await freshDeal('agent', 'company')
    const added = await addOwner(await open(link.token), { parentPartyId: party.id, dealId: deal.id, kind: 'individual', displayName: 'Demo Owner Review', ownershipPercent: 100, controlBasis: 'shares' })
    const input = { partyId: added.owner.id, kind: 'share_with_developer', textVersion: 'demo-1', locale: 'en', accepted: true } as const
    expect(await code(async () => recordConsent(await open(link.token), input))).toBe('not_found')
    if (added.ownerLink === null) throw new Error('An owner who is a person gets a link')
    expect(await code(async () => recordConsent(await open(added.ownerLink?.token ?? ''), input))).toBe('no error')
  })

  it('refuses a link for a party on a deal the party is not on', async () => {
    const first = await freshDeal('agent')
    const second = await freshDeal('agent')
    expect(await code(() => issuePartyLink(h.as('agent'), { partyId: first.party.id, dealId: second.deal.id }))).toBe('invalid_input')
  })

  it('gives the link holder a store with no screening results, risk reasons or other people in it', async () => {
    const { link } = await freshDeal('agent')
    const ctx = await open(link.token)
    const screenings = await ctx.store.screenings.list(REALTY)
    expect(screenings.length).toBeGreaterThan(0)
    expect(screenings.every((row) => row.matches.length === 0 && row.result === 'completed')).toBe(true)
    expect(await ctx.store.riskAssessments.list(REALTY)).toEqual([])
    expect(await ctx.store.decisions.list(REALTY)).toEqual([])
    const system = h.asSystem(REALTY)
    expect((await system.store.screenings.list(REALTY)).every((row) => row.matches.length === 0)).toBe(true)
    expect(await system.store.riskAssessments.list(REALTY)).toEqual([])
  })

  it('counts every try against the client, and a token that matches no link against everyone together, whatever the token looks like', async () => {
    const perClient = createSlidingWindowRateLimiter({ limit: 3, windowMs: 60_000, now: () => h.now.getTime() })
    const everyone = createSlidingWindowRateLimiter({ limit: 6, windowMs: 60_000, now: () => h.now.getTime() })
    const ctx = { system: h.system, now: h.now, rateLimiter: perClient, globalRateLimiter: everyone }
    const tooLong = 'x'.repeat(500)
    for (let i = 0; i < 3; i += 1) expect(await openPartyLink(ctx, { token: tooLong, clientKey: 'one' })).toEqual({ ok: false, reason: 'unavailable' })
    expect(await openPartyLink(ctx, { token: tooLong, clientKey: 'one' })).toEqual({ ok: false, reason: 'rate_limited' })
    /* A caller who changes the address they claim still runs into the limit for everyone. A try refused per client is counted nowhere else (doors pass, 11 December 2026), so three tries of six are spent. */
    expect(await openPartyLink(ctx, { token: 'guess', clientKey: 'two' })).toEqual({ ok: false, reason: 'unavailable' })
    expect(await openPartyLink(ctx, { token: 'guess', clientKey: 'three' })).toEqual({ ok: false, reason: 'unavailable' })
    expect(await openPartyLink(ctx, { token: 'guess', clientKey: 'four' })).toEqual({ ok: false, reason: 'unavailable' })
    expect(await openPartyLink(ctx, { token: 'guess', clientKey: 'five' })).toEqual({ ok: false, reason: 'rate_limited' })
  })

  it('keeps tokens out of the store, the events and the seed summary of every other link', async () => {
    const { link } = await freshDeal('agent')
    const everything = JSON.stringify({
      links: await h.host.store.links.list(REALTY),
      events: await h.host.store.events.list(h.as('officer').caller as never, REALTY),
    })
    expect(everything).not.toContain(link.token)
    expect(everything).toContain(sha256Hex(link.token))
  })
})

describe('uploads', () => {
  it('stores a document under the party, named by its hash, and refuses the wrong type, size or name', async () => {
    const { party, deal, link } = await freshDeal('agent')
    const ctx = await open(link.token)
    const bytes = pdf('Demo bank statement')
    const stored = await uploadPartyDocument(ctx, { partyId: party.id, fileName: '../../etc/passwd.pdf', contentType: 'application/pdf', bytes })
    expect(stored.sha256).toBe(sha256Hex(bytes))
    expect(stored.path).toBe(`uploads/${REALTY}/${party.id}/${stored.sha256}.pdf`)
    expect(stored.path).not.toMatch(/passwd|\.\./)
    expect(await h.gateways.storage.get(stored.path)).toEqual(bytes)

    expect(await code(() => uploadPartyDocument(ctx, { partyId: party.id, fileName: 'a.exe', contentType: 'application/x-msdownload' as never, bytes }))).toBe('invalid_input')
    /* The declared type must agree with the first bytes of the file. */
    expect(await code(() => uploadPartyDocument(ctx, { partyId: party.id, fileName: 'a.pdf', contentType: 'application/pdf', bytes: new TextEncoder().encode('<script>') }))).toBe('invalid_input')
    expect(await code(() => uploadPartyDocument(ctx, { partyId: party.id, fileName: 'a.png', contentType: 'image/png', bytes }))).toBe('invalid_input')
    expect(await code(() => uploadPartyDocument(ctx, { partyId: party.id, fileName: 'a.pdf', contentType: 'application/pdf', bytes: new Uint8Array(0) }))).toBe('invalid_input')
    const big = new Uint8Array(UPLOAD_MAX_BYTES + 1)
    big.set(bytes)
    expect(await code(() => uploadPartyDocument(ctx, { partyId: party.id, fileName: 'a.pdf', contentType: 'application/pdf', bytes: big }))).toBe('invalid_input')
    /* Someone else's party, a viewer and a developer are refused. */
    expect(await code(() => uploadPartyDocument(ctx, { partyId: h.seed.parties.palmCourtBuyer, fileName: 'a.pdf', contentType: 'application/pdf', bytes }))).toBe('not_found')
    expect(await code(() => uploadPartyDocument(h.as('viewer'), { partyId: party.id, fileName: 'a.pdf', contentType: 'application/pdf', bytes }))).toBe('not_permitted')
    expect(await code(() => uploadPartyDocument(h.as('developer-owner'), { partyId: party.id, fileName: 'a.pdf', contentType: 'application/pdf', bytes }))).toBe('not_permitted')

    const events = (await h.host.store.events.list(h.as('officer').caller as never, REALTY, { kind: 'document.uploaded' })) as EventRecord[]
    expect(events.filter((event) => event.subjectId === party.id)).toHaveLength(1)

    /* Source of funds takes only documents uploaded for that same party. */
    expect(await code(() => submitSourceOfFunds(ctx, { partyId: party.id, dealId: deal.id, sourceType: 'savings', description: 'Demo', documents: [stored] }))).toBe('no error')
    const other = await freshDeal('agent')
    expect(await code(async () => submitSourceOfFunds(await open(other.link.token), { partyId: other.party.id, sourceType: 'savings', description: 'Demo', documents: [stored] }))).toBe('invalid_input')
    expect(await code(() => submitSourceOfFunds(ctx, { partyId: party.id, sourceType: 'savings', description: 'Demo', documents: [{ path: `uploads/${REALTY}/${party.id}/../x.pdf`, sha256: stored.sha256 }] }))).toBe('invalid_input')
  })
})

describe('no tipping off, for everyone outside compliance', () => {
  const REPORT_TYPES = /\b(REAR|DPMSR|STR|SAR|HRCA?|CNMR|PNMR|AIFT?|RFIT?)\b/
  const REPORT_WORDS = /report|go\s?aml|suspici|draft|filing|filed|tipping|without delay|deadline/i

  async function check(name: string, value: unknown) {
    const text = JSON.stringify(value) ?? ''
    for (const report of await reportsOf(h.as('officer'))) expect(text, `${name} holds a report id`).not.toContain(`"${report.id}"`)
    expect(text, `${name} names a report type`).not.toMatch(REPORT_TYPES)
    expect(text, `${name} uses report wording`).not.toMatch(REPORT_WORDS)
    expect(text, `${name} carries chain positions`).not.toMatch(/"seq"|"prevHash"/)
  }

  it('gives agents, viewers, link holders and developers nothing about the Creek Vista draft or the flagged suspicion', async () => {
    const officer = h.as('officer')
    const all = await reportsOf(officer)
    expect(all.some((report) => report.type === 'REAR' && report.dealId === h.seed.deals.creekVista)).toBe(true)
    expect(all.some((report) => report.type === 'STR' && report.dealId === h.seed.deals.declined)).toBe(true)

    for (const persona of ['agent', 'agent-2', 'viewer'] as const) {
      const ctx = () => h.as(persona)
      await check(`${persona} dealsForAgent`, await dealsForAgent(ctx()))
      for (const dealId of [h.seed.deals.creekVista, h.seed.deals.declined]) {
        const view = await dealStatusForAgent(ctx(), { dealId }).catch((error: unknown) => (error as UseCaseError).code)
        await check(`${persona} dealStatusForAgent`, view)
      }
      /* The workspace reads built in M4 (added by the integration review). */
      await check(`${persona} dealListForAgent`, await dealListForAgent(ctx()))
      for (const dealId of [h.seed.deals.creekVista, h.seed.deals.declined]) {
        await check(`${persona} dealFileForAgent`, await dealFileForAgent(ctx(), { dealId }).catch((error: unknown) => (error as UseCaseError).code))
      }
      const listed = await partiesForAgent(ctx())
      await check(`${persona} partiesForAgent`, listed)
      for (const party of listed.parties) {
        await check(`${persona} partyForAgent`, await partyForAgent(ctx(), { partyId: party.partyId }).catch((error: unknown) => (error as UseCaseError).code))
      }
      const store = ctx().store
      for (const name of ['deals', 'parties', 'payments', 'screenings', 'matchDecisions', 'riskAssessments', 'enhancedChecks', 'decisions', 'legalHolds', 'verifications', 'sourceOfFunds', 'files', 'shares', 'retentionEvents'] as const) {
        await check(`${persona} store.${name}`, await store[name].list(REALTY))
      }
      await check(`${persona} events`, await store.events.list(ctx().caller as never, REALTY))
      await check(`${persona} reports`, await store.reports.list(ctx().caller as never, REALTY))
      await check(`${persona} filings`, await store.reportFilings.list(ctx().caller as never, REALTY))
      for (const refused of [() => queueForOfficer(ctx()), () => recomputeRetention(ctx(), { subjectType: 'deal', subjectId: h.seed.deals.creekVista })]) {
        const error = await refused().catch((caught: unknown) => caught as UseCaseError)
        await check(`${persona} refusal`, { code: (error as UseCaseError).code, message: (error as UseCaseError).message, details: (error as UseCaseError).details })
      }
    }

    /* The developer: the two shared files, one of them Creek Vista. */
    const files = await sharedFilesForDeveloper(h.as('developer-owner'))
    expect(files).toHaveLength(2)
    await check('developer files', files)
    for (const persona of ['developer-owner', 'developer-member'] as const) {
      for (const file of files) await check(`${persona} sharedFileForDeveloper`, await sharedFileForDeveloper(h.as(persona), { fileId: file.fileId }))
      await check(`${persona} projectsForDeveloper`, await projectsForDeveloper(h.as(persona)))
      await check(`${persona} brokersForDeveloper`, await brokersForDeveloper(h.as(persona)))
      await check(`${persona} developerSettings`, await developerSettings(h.as(persona)))
    }

    /* The buyer on Palm Court, whose screening holds a possible match. */
    const link = await open(h.seed.openLink.token)
    await check('link view', await partyLinkView(link))
    await check('link flow view', await linkFlowView(link))
    await check('link screening', await runScreening(link, { partyId: h.seed.openLink.partyId }))
    for (const name of ['parties', 'screenings', 'riskAssessments', 'decisions', 'payments', 'verifications'] as const) await check(`link store.${name}`, await link.store[name].list(REALTY))

    /* Every email anyone was sent. */
    await check('outbox', await h.gateways.email.list())
  })

  /*
   * Added with the desk's reports list: a report drafted through the desk
   * reaches no agent or viewer of the client, and the desk's activity lines
   * about reports reach no one at the desk who is not named for the client.
   */
  it('gives the client staff and an officer who only assists nothing about a report raised through the desk', async () => {
    const ESTATES_ORG = DEMO_ORGS.estates.id
    const named = h.as('managed-officer', ESTATES_ORG)
    const raised = await deskFlagSuspicion(named, { reportType: 'SAR', dealId: h.seed.deals.estates, reason: 'Demo grounds for the desk sweep' })
    const ids = (await named.store.reports.list(named.caller as never, ESTATES_ORG)).map((report) => report.id)
    expect(ids).toContain(raised.reportId)
    async function checkHere(name: string, value: unknown) {
      const text = JSON.stringify(value) ?? ''
      for (const id of ids) expect(text, `${name} holds a report id`).not.toContain(`"${id}"`)
      expect(text, `${name} names a report type`).not.toMatch(REPORT_TYPES)
      expect(text, `${name} uses report wording`).not.toMatch(REPORT_WORDS)
    }
    const agent = () => h.asUser('user-demo-estates-agent')
    await checkHere('estates agent dealsForAgent', await dealsForAgent(agent()))
    await checkHere('estates agent dealStatusForAgent', await dealStatusForAgent(agent(), { dealId: h.seed.deals.estates }).catch((error: unknown) => (error as UseCaseError).code))
    await checkHere('estates agent events', await agent().store.events.list(agent().caller as never, ESTATES_ORG))
    await checkHere('estates agent reports', await agent().store.reports.list(agent().caller as never, ESTATES_ORG))
    await checkHere('estates agent desk events', await agent().store.events.list(agent().caller as never, DESK))

    /* Named, the managed officer sees the line for the report they raised. */
    const asNamed = await deskClientService(h.as('managed-officer'), { orgId: ESTATES_ORG })
    expect(asNamed.activity.map((line) => line.action)).toContain('report_raised')

    /* The managed officer, no longer named at Demo Estates and only assisting there. */
    const [assignment] = await h.host.store.managedAssignments.list(DESK, { clientOrgId: ESTATES_ORG, userId: 'user-demo-managed-officer' })
    if (!assignment) throw new Error('The seed names the managed officer for Demo Estates')
    await h.host.store.managedAssignments.update(DESK, assignment.id, { namedAsOfficer: false })
    const assisting = await deskClientService(h.as('managed-officer'), { orgId: ESTATES_ORG })
    for (const action of ['report_raised', 'report_marked_ready', 'report_filed']) expect(assisting.activity.map((line) => line.action)).not.toContain(action)
    await checkHere('assisting officer deskClientService', assisting)
    expect(await code(() => deskFlagSuspicion(h.as('managed-officer', ESTATES_ORG), { reportType: 'STR', dealId: h.seed.deals.estates, reason: 'x' }))).toBe('not_permitted')
  })

  /*
   * Added by the integration of M7 to M15: the views built since M6 that
   * someone outside compliance can receive. Sales staff at the dealer (a
   * DPMSR draft on the cash sale), staff at the engagement firms (a red flag
   * and a suspicion report on an engagement), an API client (a REAR draft on
   * a deal it made through the API) and the link holder's reuse step.
   */
  it('gives dealer sales staff, engagement staff, API clients and the reuse step nothing about a report, a red flag or a suspicion', async () => {
    const reportIdsOf = async (persona: 'dealer-officer' | 'csp-officer' | 'auditors-officer' | 'officer', orgId: string) =>
      (await h.as(persona).store.reports.list(h.as(persona).caller as never, orgId)).map((report) => report.id)
    async function checkIn(name: string, value: unknown, reportIds: string[]) {
      const text = JSON.stringify(value) ?? ''
      for (const id of reportIds) expect(text, `${name} holds a report id`).not.toContain(`"${id}"`)
      await check(name, value)
    }

    /* Dealer: the cash sale at the dealer report amount has an officer-only draft. */
    const DEALER = DEMO_ORGS.dealer.id
    const dealerReports = await reportIdsOf('dealer-officer', DEALER)
    expect(dealerReports.length).toBeGreaterThan(0)
    const sales = () => h.as('dealer-sales')
    const home = await dealerSalesHome(sales())
    expect(home.sales.length).toBeGreaterThanOrEqual(4)
    await checkIn('dealer-sales dealerSalesHome', home, dealerReports)
    for (const sale of home.sales) await checkIn(`dealer-sales dealerSaleForSales ${sale.saleId}`, await dealerSaleForSales(sales(), { saleId: sale.saleId }), dealerReports)
    const customers = await dealerCustomersForSales(sales())
    await checkIn('dealer-sales dealerCustomersForSales', customers, dealerReports)
    for (const customer of customers.customers) await checkIn('dealer-sales dealerCustomerForSales', await dealerCustomerForSales(sales(), { customerId: customer.partyId }), dealerReports)
    await checkIn('dealer-sales events', await sales().store.events.list(sales().caller as never, DEALER), dealerReports)

    /* Engagements: the seed records a red flag on the CSP engagement; a suspicion report on each is added here. */
    for (const firm of ['csp', 'auditors'] as const) {
      const seeded = h.seed.engagements[firm]
      const officer = h.as(`${firm}-officer`)
      await flagSuspicion(officer, { reportType: 'STR', dealId: seeded.engagementId, partyId: seeded.clientPartyId, reason: 'Demo grounds for the integration sweep' })
      const reports = await reportIdsOf(`${firm}-officer`, seeded.orgId)
      expect(reports.length).toBeGreaterThan(0)
      const staff = () => h.as(`${firm}-staff`)
      await checkIn(`${firm}-staff engagementWorkspace`, await engagementWorkspace(staff()), reports)
      await checkIn(`${firm}-staff engagementsForStaff`, await engagementsForStaff(staff()), reports)
      await checkIn(`${firm}-staff engagementForStaff`, await engagementForStaff(staff(), { engagementId: seeded.engagementId }), reports)
      await checkIn(`${firm}-staff events`, await staff().store.events.list(staff().caller as never, seeded.orgId), reports)
      await checkIn(`${firm}-staff riskAssessments`, await staff().store.riskAssessments.list(seeded.orgId), reports)
    }

    /* API client: a deal made through the API, with AED 60,000 in cash, which gives a REAR draft in the console. */
    const api = () => buildApiCtx(h.base(), REALTY)
    const deal = await apiCreateDeal(api(), { type: 'sale', emirate: 'Dubai', community: 'Demo Api Sweep', unit: '7', tenure: 'freehold', priceAed: 900_000 })
    const party = await apiAddParty(api(), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Api Sweep', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const payment = await apiRecordPayment(api(), { dealId: deal.id, method: 'cash', amountAed: 60_000 })
    const realtyReports = await reportIdsOf('officer', REALTY)
    expect((await reportsOf(h.as('officer'), { dealId: deal.id })).some((report) => report.type === 'REAR')).toBe(true)
    await checkIn('api payment', payment, realtyReports)
    await checkIn('api deal', await apiGetDeal(api(), { dealId: deal.id }), realtyReports)
    await checkIn('api party', await apiGetParty(api(), { partyId: party.id }), realtyReports)
    await checkIn('api list', await apiListDeals(api()), realtyReports)
    await checkIn('api events', await api().store.events.list(api().caller as never, REALTY), realtyReports)

    /* The reuse step on the link of the Palm Court buyer, whose screening holds a possible match. */
    await check('link reuse offer', await reuseOfferForLink(await open(h.seed.openLink.token)))
  })

  it('answers a payment the same way whether or not it calls for a report, even when the draft cannot be written', async () => {
    const quiet = await freshDeal('agent')
    const plain = await recordPayment(h.as('agent'), { dealId: quiet.deal.id, method: 'bank_transfer', amountAed: 60_000 })
    const loud = await freshDeal('agent')
    const failing: Ctx = { ...h.as('agent'), system: { ...h.system, syncReportDrafts: async () => Promise.reject(new Error('REAR draft could not be written')) } }
    const cash = await recordPayment(failing, { dealId: loud.deal.id, method: 'cash', amountAed: 60_000 })
    expect(Object.keys(cash)).toEqual(Object.keys(plain))
    expect(Object.keys(cash.payment).sort()).toEqual(Object.keys(plain.payment).sort())
    /* The failure is on the officer's record, and only there. */
    const forOfficer = (await h.as('officer').store.events.list(h.as('officer').caller as never, REALTY, { subjectId: loud.deal.id })) as EventRecord[]
    expect(forOfficer.some((event) => event.kind === 'report.draft_sync_failed' && event.officerOnly)).toBe(true)
    const forAgent = await h.as('agent').store.events.list(h.as('agent').caller as never, REALTY, { subjectId: loud.deal.id })
    await check('agent events after a failed sync', forAgent)
  })

  it('keeps the rating everyone can see unchanged when an officer assesses again after flagging a suspicion', async () => {
    const partyId = h.seed.parties.creekVistaBuyer
    const before = (await h.as('agent').store.parties.get(REALTY, partyId))?.riskRating
    await flagSuspicion(h.as('officer'), { reportType: 'STR', dealId: h.seed.deals.creekVista, partyId, reason: 'Demo grounds' })
    const assessed = await assessPartyRisk(h.as('officer'), { partyId, dealId: h.seed.deals.creekVista, onboardingChannel: 'face_to_face' })
    expect(assessed.riskAssessment.factors.length).toBeGreaterThan(0)
    expect((await h.as('agent').store.parties.get(REALTY, partyId))?.riskRating).toBe(before)
    expect((await dealStatusForAgent(h.as('agent'), { dealId: h.seed.deals.creekVista })).status).toBe('with_compliance')
  })

  it('gives nobody outside compliance anything about emergency access by the platform team, or what was read under it', async () => {
    h.host.setNow(h.now)
    const reason = 'Demo owner asked us to check the STR draft before filing in goAML'
    const { grantId } = await requestEmergencyAccess(h.as('platform-admin'), { orgId: REALTY, reason, hours: 1 })
    const record = await emergencyRecordForPlatform(h.as('platform-admin'), { grantId })
    expect(record.reports.length).toBeGreaterThan(0)
    for (const persona of ['agent', 'agent-2', 'viewer', 'developer-owner', 'developer-member'] as const) {
      const ctx = () => h.as(persona)
      const store = ctx().store
      for (const [name, value] of [
        ['emergencyAccess', await store.emergencyAccess.list(REALTY)],
        ['accessLog', await store.accessLog.list(REALTY)],
        ['events', await store.events.list(ctx().caller as never, REALTY)],
      ] as const) {
        await check(`${persona} store.${name} after emergency access`, value)
        expect(JSON.stringify(value), `${persona} store.${name}`).not.toContain(grantId)
        expect(JSON.stringify(value), `${persona} store.${name}`).not.toMatch(/emergency/i)
      }
      const error = await emergencyAccessForOfficer(ctx()).catch((caught: unknown) => caught as UseCaseError)
      await check(`${persona} emergencyAccessForOfficer refusal`, { code: (error as UseCaseError).code, message: (error as UseCaseError).message, details: (error as UseCaseError).details })
      expect((error as UseCaseError).code).toBe('not_permitted')
    }
    /* The platform's ordinary views of the organisation stay names, states and counts. */
    await check('platformOrganisation after emergency access', await platformOrganisation(h.as('platform-admin'), { orgId: REALTY }))
    await check('emergencyForPlatform after emergency access', await emergencyForPlatform(h.as('platform-admin')))
  })
})

describe('events', () => {
  it('hold no names, addresses or references of the people they are about', async () => {
    const names = new Set<string>()
    for (const org of [REALTY, ESTATES]) for (const party of await h.host.store.parties.list(org)) names.add(party.displayName)
    for (const org of Object.values(DEMO_ORGS)) {
      const events = (await h.host.store.events.list({ userId: 'x', orgId: org.id, role: 'owner', orgType: 'brokerage' }, org.id)) as EventRecord[]
      const officer = org.id === REALTY ? ((await h.as('officer').store.events.list(h.as('officer').caller as never, REALTY)) as EventRecord[]) : events
      for (const event of officer) {
        const text = `${event.summary} ${event.kind} ${event.subjectId} ${event.actor}`
        for (const name of names) expect(text, event.kind).not.toContain(name)
        expect(text, event.kind).not.toMatch(/@|DEMO-(TITLE|TL|MOET|GOAML)/)
      }
    }
  })

  it('are written for a verification result that changes without completing', async () => {
    const { party, link } = await freshDeal('agent')
    const ctx = await open(link.token)
    const started = await startVerification(ctx, { partyId: party.id })
    const pending: Ctx = {
      ...ctx,
      gateways: { ...ctx.gateways, identity: { ...ctx.gateways.identity, fetchResult: async () => ({ status: 'pending', reviewAnswer: null, rejectLabels: [], resultHash: 'a'.repeat(64), label: null }) } },
    }
    expect((await applyVerificationResult(pending, { verificationId: started.verificationId })).changed).toBe(true)
    const events = (await h.host.store.events.list(h.as('officer').caller as never, REALTY, { subjectId: party.id })) as EventRecord[]
    expect(events.map((event) => event.kind)).toContain('verification.updated')
  })

  it('carry the time of the request, and so does the email outbox', async () => {
    h.now = new Date('2026-12-10T10:00:00.000Z')
    const { party, deal } = await freshDeal('agent')
    await issuePartyLink(h.as('agent'), { partyId: party.id, dealId: deal.id, email: 'demo.review@example.test' })
    const sent = (await h.gateways.email.list()).at(-1)
    expect(sent?.sentAt).toBe('2026-12-10T10:00:00.000Z')
    /* The seed's own emails carry seed times, so a seed is the same every time it runs. */
    const first = (await h.gateways.email.list())[0]
    expect(first?.sentAt.slice(0, 10)).toBe('2026-11-30')
  })
})

describe('the developer', () => {
  it('leaves an access log entry in the brokerage each time a shared file is shown', async () => {
    const before = (await h.host.store.accessLog.list(REALTY)).length
    const files = await sharedFilesForDeveloper(h.as('developer-member'))
    const log = await h.host.store.accessLog.list(REALTY)
    expect(log.length).toBe(before + files.length)
    expect(log.at(-1)).toMatchObject({ viewerUserId: 'user-demo-developer-member', viewerOrgId: DEMO_ORGS.developments.id, at: h.now.toISOString() })
  })

  it('records a retention event with an event of its own', async () => {
    await recordRetentionEvent(h.as('officer'), { subjectType: 'deal', subjectId: h.seed.deals.cleared, kind: 'occasional_transaction_completed', occurredOn: '2026-12-01' })
    /* The seed's declined deal has its own (recordDecision writes a retention event when a relationship ends). */
    const events = ((await h.as('officer').store.events.list(h.as('officer').caller as never, REALTY, { kind: 'retention.recomputed' })) as EventRecord[]).filter((event) => event.subjectId === h.seed.deals.cleared)
    expect(events).toHaveLength(1)
  })
})
