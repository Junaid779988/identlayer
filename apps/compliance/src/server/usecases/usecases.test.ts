import { createSlidingWindowRateLimiter, hashLinkToken, OrgAccessError, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  addOwner,
  addParty,
  applyVerificationResult,
  assessPartyRisk,
  clientsForDesk,
  completePartyLink,
  createDeal,
  dealsForAgent,
  dealStatusForAgent,
  flagSuspicion,
  issuePartyLink,
  markReportFiled,
  markReportReady,
  openPartyLink,
  organisationsForPlatform,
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
  sharedFilesForDeveloper,
  startVerification,
  submitSourceOfFunds,
  uploadPartyDocument,
  UseCaseError,
  verifySourceOfFunds,
  type Ctx,
} from './index'
import { readEntry } from '../../test/entry-read'

const REALTY = DEMO_ORGS.realty.id
let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'no error'
}

const reportsOf = (ctx: Ctx, where?: object) => ctx.store.reports.list(ctx.caller as never, ctx.orgId, where)

/** A new deal with one individual buyer who has an open link. */
async function freshDeal(persona: 'agent' | 'agent-2' = 'agent') {
  const { deal } = await createDeal(h.as(persona), { type: 'sale', emirate: 'Dubai', community: 'Demo Test Court', unit: '1', tenure: 'freehold', priceAed: 900_000 })
  const { party } = await addParty(h.as(persona), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Test', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const link = await issuePartyLink(h.as(persona), { partyId: party.id, dealId: deal.id })
  return { deal, party, link }
}

async function open(token: string) {
  const limiter = createSlidingWindowRateLimiter({ limit: 50, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

describe('deals and parties', () => {
  it('creates a deal for the agent who started it, with events', async () => {
    const { deal, party } = await freshDeal()
    expect(deal).toMatchObject({ status: 'open', agentUserId: 'user-demo-agent', sector: 'ae.real_estate' })
    const events = await h.as('agent').store.events.list(h.as('agent').caller as never, REALTY, { subjectId: deal.id })
    expect(events.map((event) => event.kind)).toEqual(['deal.created'])
    expect(party.status).toBe('invited')
  })

  it('refuses a viewer, a developer and bad input', async () => {
    const input = { type: 'sale', emirate: 'Dubai', community: 'Demo', unit: '1' } as const
    expect(await code(createDeal(h.as('viewer'), input))).toBe('not_permitted')
    expect(await code(createDeal(h.as('developer-owner'), input))).toBe('not_permitted')
    expect(await code(createDeal(h.as('agent'), { ...input, unit: '' }))).toBe('invalid_input')
  })

  it('keeps one agent out of another agent\'s deal', async () => {
    const { deal } = await freshDeal('agent')
    expect(await code(dealStatusForAgent(h.as('agent-2'), { dealId: deal.id }))).toBe('not_found')
    expect(await code(addParty(h.as('agent-2'), { dealId: deal.id, side: 'seller', kind: 'individual', displayName: 'Demo Seller Test' }))).toBe('not_found')
    expect((await dealsForAgent(h.as('agent-2'))).some((view) => view.dealId === deal.id)).toBe(false)
  })
})

describe('party links', () => {
  it('stores only the hash of the token', async () => {
    const { link } = await freshDeal()
    const row = await h.host.store.links.get(REALTY, link.linkId)
    expect(row?.tokenHash).toBe(hashLinkToken(link.token))
    expect(JSON.stringify(row)).not.toContain(link.token)
    expect(link.url).toBe(`https://demo.identlayer.test/l/${link.token}`)
  })

  it('opens for the right token and refuses everything else the same way', async () => {
    const { link, party } = await freshDeal()
    const limiter = createSlidingWindowRateLimiter({ limit: 50, windowMs: 60_000, now: () => h.now.getTime() })
    const pub = { system: h.system, now: h.now, rateLimiter: limiter }
    const good = await openPartyLink(pub, { token: link.token, clientKey: 'a' })
    expect(good).toMatchObject({ ok: true, actor: { kind: 'link', partyId: party.id, orgId: REALTY } })
    expect(await openPartyLink(pub, { token: `${link.token}x`, clientKey: 'a' })).toEqual({ ok: false, reason: 'unavailable' })
    expect(await openPartyLink(pub, { token: '', clientKey: 'a' })).toEqual({ ok: false, reason: 'unavailable' })
    const later = { ...pub, now: new Date(h.now.getTime() + 73 * 3_600_000) }
    expect(await openPartyLink(later, { token: link.token, clientKey: 'a' })).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('is single use: once the party submits, the link is closed', async () => {
    const { link } = await freshDeal()
    await completePartyLink(await open(link.token))
    await expect(open(link.token)).rejects.toThrow('unavailable')
  })

  it('is rate limited before anything is looked up', async () => {
    const { link } = await freshDeal()
    const limiter = createSlidingWindowRateLimiter({ limit: 2, windowMs: 60_000, now: () => h.now.getTime() })
    const pub = { system: h.system, now: h.now, rateLimiter: limiter }
    await openPartyLink(pub, { token: 'wrong', clientKey: 'one' })
    await openPartyLink(pub, { token: 'wrong', clientKey: 'one' })
    expect(await openPartyLink(pub, { token: link.token, clientKey: 'one' })).toEqual({ ok: false, reason: 'rate_limited' })
    expect((await openPartyLink(pub, { token: link.token, clientKey: 'two' })).ok).toBe(true)
  })

  it('emails the link through the email gateway when an address is given', async () => {
    const { deal, party } = await freshDeal()
    const before = (await h.gateways.email.list()).length
    const link = await issuePartyLink(h.as('agent'), { partyId: party.id, dealId: deal.id, email: 'demo.buyer@example.test' })
    const sent = (await h.gateways.email.list()).slice(before)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ to: 'demo.buyer@example.test', tag: 'party_link' })
    expect(sent[0]?.text).toContain(link.url)
    /* One email per link, keyed by the link id only (no address). */
    expect(sent[0]?.idempotencyKey).toBe(`party-link:${link.linkId}`)
    expect(sent[0]?.idempotencyKey).not.toContain('demo.buyer')
  })

  it('lets a link holder act for their own party only', async () => {
    const { link, party } = await freshDeal()
    const other = h.seed.parties.creekVistaBuyer
    const ctx = await open(link.token)
    expect(await code(recordConsent(ctx, { partyId: other, kind: 'checks', textVersion: 't', locale: 'en', accepted: true }))).toBe('not_found')
    expect(await code(startVerification(ctx, { partyId: other }))).toBe('not_found')
    expect((await partyLinkView(ctx)).party.id).toBe(party.id)
    expect(await ctx.store.reports.list(ctx.caller as never, REALTY)).toEqual([])
    expect(await ctx.store.events.list(ctx.caller as never, REALTY)).toEqual([])
    await expect(ctx.store.decisions.append(ctx.caller as never, REALTY, { subjectType: 'party', subjectId: party.id, decision: 'proceed', reason: 'x' })).rejects.toBeInstanceOf(OrgAccessError)
    expect(await ctx.store.parties.list(DEMO_ORGS.estates.id)).toEqual([])
  })
})

describe('the buyer steps', () => {
  it('records consent only from the party, moves them on, and shows the steps', async () => {
    const { link, party } = await freshDeal()
    expect(await code(recordConsent(h.as('agent'), { partyId: party.id, kind: 'checks', textVersion: 't', locale: 'en', accepted: true }))).toBe('not_permitted')
    const ctx = await open(link.token)
    expect((await partyLinkView(ctx)).steps).toEqual({ consent: false, identity: 'open', owners: null, sourceOfFunds: false })
    const { consentEventId } = await recordConsent(ctx, { partyId: party.id, kind: 'checks', textVersion: 'v1', locale: 'en', accepted: true })
    expect(consentEventId).toMatch(/^[0-9a-f]{64}$/)
    expect((await h.host.store.parties.get(REALTY, party.id))?.status).toBe('in_progress')
    expect((await partyLinkView(ctx)).steps.consent).toBe(true)
  })

  it('starts a labelled simulated check and applies its result once', async () => {
    const { link, party } = await freshDeal()
    const ctx = await open(link.token)
    const started = await startVerification(ctx, { partyId: party.id })
    expect(started.label).toBe('Simulated check')
    const first = await applyVerificationResult(ctx, { verificationId: started.verificationId })
    expect(first).toMatchObject({ status: 'completed', reviewAnswer: 'GREEN', changed: true, label: 'Simulated check' })
    const again = await applyVerificationResult(h.asSystem(REALTY, 'webhook:sumsub'), { verificationId: started.verificationId })
    expect(again.changed).toBe(false)
    const events = (await h.as('officer').store.events.list(h.as('officer').caller as never, REALTY, { subjectId: party.id })) as EventRecord[]
    expect(events.filter((event) => event.kind === 'verification.passed')).toHaveLength(1)
    expect(events.find((event) => event.kind === 'verification.passed')?.summary).toBe('Identity check passed (Simulated check)')
    expect((await partyLinkView(ctx)).steps.identity).toBe('done')
  })

  it('builds a company ownership tree, and each owner gets their own link', async () => {
    const { deal } = await freshDeal()
    const { party: company } = await addParty(h.as('agent'), { dealId: deal.id, side: 'seller', kind: 'company', displayName: 'Demo Seller Co' })
    const link = await issuePartyLink(h.as('agent'), { partyId: company.id, dealId: deal.id })
    const ctx = await open(link.token)
    const holding = await addOwner(ctx, { parentPartyId: company.id, dealId: deal.id, kind: 'company', displayName: 'Demo Parent Co', role: 'shareholder', ownershipPercent: 100, controlBasis: 'shares' })
    expect(holding.ownerLink).toBeNull()
    const person = await addOwner(ctx, { parentPartyId: holding.owner.id, dealId: deal.id, kind: 'individual', displayName: 'Demo Owner Person', role: 'shareholder', ownershipPercent: 100, controlBasis: 'shares' })
    expect(person.ownerLink?.token).toBeTruthy()
    /* The owner's link is for the owner alone. */
    const ownerCtx = await open(person.ownerLink?.token ?? '')
    expect((await partyLinkView(ownerCtx)).party.displayName).toBe('Demo Owner Person')
    expect(await code(startVerification(ownerCtx, { partyId: company.id }))).toBe('not_found')
    expect(await code(addOwner(ownerCtx, { parentPartyId: person.owner.id, kind: 'individual', displayName: 'Demo Nobody' }))).toBe('invalid_input')
    /* The seeded company has both of its owners traced. */
    const view = await dealStatusForAgent(h.as('agent'), { dealId: h.seed.deals.marinaGate })
    expect(view.parties.find((party) => party.partyId === h.seed.parties.demoHoldings)?.steps.owners).toBe('done')
  })

  it('takes source of funds with document references that must match storage', async () => {
    const { link, party, deal } = await freshDeal()
    const ctx = await open(link.token)
    const stored = await uploadPartyDocument(ctx, { partyId: party.id, contentType: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.4 demo') })
    const bad = { partyId: party.id, dealId: deal.id, sourceType: 'salary' as const, description: 'Demo', documents: [{ path: stored.path, sha256: '0'.repeat(64) }] }
    expect(await code(submitSourceOfFunds(ctx, bad))).toBe('invalid_input')
    const { sourceOfFunds } = await submitSourceOfFunds(ctx, { ...bad, documents: [{ path: stored.path, sha256: stored.sha256 }] })
    expect(sourceOfFunds).toMatchObject({ documentPaths: [stored.path], verifiedAt: null })
    expect(await code(verifySourceOfFunds(h.as('agent'), { sourceOfFundsId: sourceOfFunds.id, note: 'x' }))).toBe('not_permitted')
    const verified = await verifySourceOfFunds(h.as('officer'), { sourceOfFundsId: sourceOfFunds.id, note: 'Checked' })
    expect(verified.sourceOfFunds.verifiedBy).toBe('user-demo-officer')
  })
})

describe('screening and match decisions', () => {
  it('stores the provider result and our own list check, each with a version hash', async () => {
    const { party } = await freshDeal()
    const result = await runScreening(h.as('agent'), { partyId: party.id })
    expect(result).toEqual({ screened: true })
    const rows = await h.host.store.screenings.list(REALTY, { partyId: party.id })
    expect(rows.map((row) => row.listId).sort()).toEqual(['ae_terrorist_lists', 'demo-list', 'unsc_consolidated'])
    const own = rows.find((row) => row.listId === 'demo-list')
    expect(own?.listVersionHash).toBe((await h.gateways.lists.snapshots())[0]?.versionHash)
    for (const row of rows) expect(row.listVersionHash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('finds the seeded possible match on the demo list and leaves it for the officer', async () => {
    const queue = await queueForOfficer(h.as('officer'))
    const match = queue.find((item) => item.kind === 'match_review' && item.dealId === h.seed.deals.marinaGate)
    expect(match).toMatchObject({ kind: 'match_review', listId: 'demo-list', listEntryReference: 'DEMO-LIST-0005', partyName: 'Demo Holdings Ltd', deadline: { kind: 'not_confirmed', openQuestion: 64 } })
  })

  it('takes a match decision from an officer only, with a reason, keyed by party and list entry', async () => {
    const queue = await queueForOfficer(h.as('officer'))
    const match = queue.find((item) => item.kind === 'match_review' && item.dealId === h.seed.deals.marinaGate)
    if (match?.kind !== 'match_review' || match.partyId === null) throw new Error('no match')
    const input = await readEntry(h.as('officer'), { partyId: match.partyId, listEntryReference: match.listEntryReference, decision: 'false_positive', reason: 'Demo: different date of birth.' } as const)
    expect(await code(recordMatchDecision(h.as('agent'), input))).toBe('not_permitted')
    expect(await code(recordMatchDecision(h.as('owner'), input))).toBe('not_permitted')
    expect(await code(recordMatchDecision(h.as('officer'), { ...input, reason: '  ' }))).toBe('invalid_input')
    expect(await code(recordMatchDecision(h.as('officer'), { ...input, listEntryReference: 'DEMO-LIST-9999' }))).toBe('not_found')
    const { matchDecision, reportIds } = await recordMatchDecision(h.as('deputy'), input)
    expect(matchDecision).toMatchObject({ decidedBy: 'user-demo-deputy', decision: 'false_positive', listEntryReference: 'DEMO-LIST-0005' })
    expect(reportIds).toEqual([])
    /* The call survives a new screening run. */
    await runScreening(h.as('officer'), { partyId: match.partyId })
    const after = await queueForOfficer(h.as('officer'))
    expect(after.some((item) => item.kind === 'match_review' && item.partyId === match.partyId)).toBe(false)
  })

  it('creates a draft with a five business day date for a partial match, marked as not confirmed', async () => {
    const queue = await queueForOfficer(h.as('officer'))
    const match = queue.find((item) => item.kind === 'match_review' && item.dealId === h.seed.deals.palmCourt)
    if (match?.kind !== 'match_review' || match.partyId === null) throw new Error('no match')
    const { reportIds } = await recordMatchDecision(h.as('officer'), {
      partyId: match.partyId,
      listEntryReference: match.listEntryReference,
      listEntryHash: (await readEntry(h.as('officer'), { partyId: match.partyId, listEntryReference: match.listEntryReference })).listEntryHash,
      decision: 'partial',
      reason: 'Demo: cannot rule it out.',
      dealId: h.seed.deals.palmCourt,
    })
    expect(reportIds).toHaveLength(1)
    const [report] = await reportsOf(h.as('officer'), { id: reportIds[0] })
    /* 9 December 2026 is a Wednesday: five business days later is Wednesday 16 December. */
    expect(report).toMatchObject({ type: 'PNMR', status: 'draft', dueAt: '2026-12-16', partyId: match.partyId })
    const item = (await queueForOfficer(h.as('officer'))).find((entry) => entry.kind === 'report' && entry.reportId === reportIds[0])
    /* Whether the day count is confirmed is the sector pack's call, copied onto the draft. The queue repeats it and never decides it. */
    expect(item?.deadline).toEqual({ kind: 'due', dueOn: '2026-12-16', businessDaysRemaining: 5, confirmed: report?.payload['deadlineConfirmed'] === true })
  })
})

describe('payments and report drafts', () => {
  it('creates a REAR draft when cash on a deal reaches AED 60,000, and none below the threshold', async () => {
    const { deal } = await freshDeal()
    await recordPayment(h.as('agent'), { dealId: deal.id, method: 'cash', amountAed: 54_999 })
    expect(await reportsOf(h.as('officer'), { dealId: deal.id })).toEqual([])
    await recordPayment(h.as('agent'), { dealId: deal.id, method: 'cash', amountAed: 5_001 })
    const reports = await reportsOf(h.as('officer'), { dealId: deal.id })
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ type: 'REAR', status: 'draft', triggerRuleId: 'rear.cash', dueAt: null })
    /* A further payment updates the open draft and does not add a second one. */
    await recordPayment(h.as('agent'), { dealId: deal.id, method: 'cash', amountAed: 10_000 })
    const after = await reportsOf(h.as('officer'), { dealId: deal.id })
    expect(after).toHaveLength(1)
    expect((after[0]?.payload['paymentIds'] as string[]).length).toBe(3)
  })

  it('has the seeded REAR draft for Creek Vista with "Deadline not confirmed"', async () => {
    const reports = await reportsOf(h.as('officer'), { dealId: h.seed.deals.creekVista })
    expect(reports.map((report) => [report.type, report.status, report.dueAt])).toEqual([['REAR', 'draft', null]])
    const item = (await queueForOfficer(h.as('officer'))).find((entry) => entry.kind === 'report' && entry.dealId === h.seed.deals.creekVista)
    expect(item).toMatchObject({ reportType: 'REAR', community: 'Creek Vista', unit: '702', deadline: { kind: 'not_confirmed', openQuestion: 4 } })
  })

  it('writes the events about a draft as officer-only, by the system', async () => {
    const events = (await h.as('officer').store.events.list(h.as('officer').caller as never, REALTY)) as EventRecord[]
    const drafts = events.filter((event) => event.kind === 'report.draft_created')
    expect(drafts.length).toBeGreaterThan(0)
    for (const event of drafts) expect(event.officerOnly).toBe(true)
    expect(drafts.some((event) => event.actor === 'system:triggers')).toBe(true)
  })
})

describe('no tipping off: what an agent can see of Creek Vista', () => {
  it('never shows a report id, type, count or wording in anything an agent gets back', async () => {
    const dealId = h.seed.deals.creekVista
    const [report] = await reportsOf(h.as('officer'), { dealId })
    if (!report) throw new Error('The seed should have a REAR draft on Creek Vista')
    const filings = await h.as('officer').store.reportFilings.list(h.as('officer').caller as never, REALTY)
    expect(filings).toEqual([])

    const agent = h.as('agent')
    const seen: Record<string, unknown> = {}
    seen['dealStatusForAgent'] = await dealStatusForAgent(agent, { dealId })
    seen['dealsForAgent'] = await dealsForAgent(agent)
    /* Another cash payment by the agent: the draft is updated behind the scenes, the agent gets the payment back. */
    seen['recordPayment'] = await recordPayment(h.as('agent'), { dealId, method: 'cash', amountAed: 5_000 })
    seen['runScreening'] = await runScreening(h.as('agent'), { partyId: h.seed.parties.creekVistaBuyer })
    seen['events'] = await agent.store.events.list(agent.caller as never, REALTY)
    seen['reports.list'] = await agent.store.reports.list(agent.caller as never, REALTY)
    seen['reports.get'] = await agent.store.reports.get(agent.caller as never, REALTY, report.id)
    seen['reportFilings'] = await agent.store.reportFilings.list(agent.caller as never, REALTY)
    seen['deal'] = await agent.store.deals.get(REALTY, dealId)
    seen['payments'] = await agent.store.payments.list(REALTY, { dealId })
    seen['parties'] = await agent.store.parties.list(REALTY)
    seen['screenings'] = await agent.store.screenings.list(REALTY)
    seen['matchDecisions'] = await agent.store.matchDecisions.list(REALTY)
    seen['riskAssessments'] = await agent.store.riskAssessments.list(REALTY)
    seen['enhancedChecks'] = await agent.store.enhancedChecks.list(REALTY)
    seen['decisions'] = await agent.store.decisions.list(REALTY)
    seen['legalHolds'] = await agent.store.legalHolds.list(REALTY)

    expect(seen['reports.list']).toEqual([])
    expect(seen['reports.get']).toBeNull()
    expect(seen['recordPayment']).toEqual({ payment: expect.objectContaining({ amountAed: 5_000, method: 'cash' }) })
    expect(Object.keys(seen['recordPayment'] as object)).toEqual(['payment'])
    expect(seen['runScreening']).toEqual({ screened: true })
    expect((seen['dealStatusForAgent'] as { status: string }).status).toBe('with_compliance')

    const allReports = await reportsOf(h.as('officer'))
    for (const [name, value] of Object.entries(seen)) {
      const text = JSON.stringify(value)
      for (const any of allReports) expect(text, `${name} holds a report id`).not.toContain(any.id)
      expect(text, `${name} names a report type`).not.toMatch(/\b(REAR|STR|SAR|HRCA?|CNMR|PNMR|AIFT?|RFI)\b/)
      expect(text, `${name} uses report wording`).not.toMatch(/report|go\s?aml|suspici|draft|filing|filed|tipping/i)
      expect(text, `${name} carries chain fields that could show a gap`).not.toMatch(/"seq"|"prevHash"/)
    }
    /* No count either: the agent's event list has no officer-only entries and says nothing about how many were removed. */
    const agentEvents = seen['events'] as Array<{ officerOnly: boolean }>
    expect(agentEvents.every((event) => event.officerOnly === false)).toBe(true)
    /* The same payment by an agent on a deal with no trigger returns the same shape. */
    const { deal } = await freshDeal()
    const quiet = await recordPayment(h.as('agent'), { dealId: deal.id, method: 'bank_transfer', amountAed: 5_000 })
    expect(Object.keys(quiet)).toEqual(Object.keys(seen['recordPayment'] as object))
  })

  it('hides sanctions matches, risk reasons and decision wording from agents, viewers and admins', async () => {
    for (const persona of ['agent', 'agent-2', 'viewer'] as const) {
      const ctx = h.as(persona)
      const screenings = await ctx.store.screenings.list(REALTY)
      expect(screenings.length).toBeGreaterThan(0)
      expect(screenings.every((row) => row.matches.length === 0 && row.result === 'completed')).toBe(true)
      expect(await ctx.store.matchDecisions.list(REALTY)).toEqual([])
      expect(await ctx.store.riskAssessments.list(REALTY)).toEqual([])
      const decisions = await ctx.store.decisions.list(REALTY)
      expect(decisions.length).toBeGreaterThan(0)
      expect(decisions.every((row) => row.reason === '' && ['proceed', 'decline'].includes(row.decision))).toBe(true)
    }
    /* The declined deal reads as "Declined" and nothing more. */
    const view = await dealStatusForAgent(h.as('agent-2'), { dealId: h.seed.deals.declined })
    expect(view.status).toBe('declined')
    expect(JSON.stringify(view)).not.toMatch(/STR|PNMR|match|suspic/i)
    /* The party row carries the rating that is safe for everyone: the partial match does not show in it. */
    const holdings = await h.as('agent').store.parties.get(REALTY, h.seed.parties.demoHoldings)
    expect(holdings?.riskRating).toBe('low')
    const full = await h.as('officer').store.riskAssessments.list(REALTY, { subjectId: h.seed.parties.demoHoldings })
    expect(full[0]?.rating).toBe('medium')
  })

  it('refuses the officer queue, suspicion flags and report actions to an agent with the same plain refusal', async () => {
    const [report] = await reportsOf(h.as('officer'), { dealId: h.seed.deals.creekVista })
    expect(await code(queueForOfficer(h.as('agent')))).toBe('not_permitted')
    expect(await code(flagSuspicion(h.as('agent'), { reportType: 'STR', dealId: h.seed.deals.creekVista, reason: 'x' }))).toBe('not_permitted')
    expect(await code(markReportReady(h.as('agent'), { reportId: report?.id ?? '' }))).toBe('not_permitted')
    expect(await code(markReportReady(h.as('agent'), { reportId: 'no-such-report' }))).toBe('not_permitted')
    expect(await code(markReportFiled(h.as('agent'), { reportId: report?.id ?? '', goamlReference: 'DEMO-REF', filedOn: '2026-12-09' }))).toBe('not_permitted')
  })
})

describe('reports', () => {
  it('lets only an officer flag a suspicion, and files nothing by itself', async () => {
    const input = { reportType: 'SAR', partyId: h.seed.parties.highRiskBuyer, reason: 'Demo grounds.' } as const
    expect(await code(flagSuspicion(h.as('owner'), input))).toBe('not_permitted')
    expect(await code(flagSuspicion(h.as('officer'), { reportType: 'SAR', reason: 'No subject' }))).toBe('invalid_input')
    const { report } = await flagSuspicion(h.as('officer'), input)
    expect(report).toMatchObject({ type: 'SAR', status: 'draft', dueAt: null, goamlReference: null, filedAt: null })
    const item = (await queueForOfficer(h.as('officer'))).find((entry) => entry.kind === 'report' && entry.reportId === report.id)
    expect(item?.deadline).toEqual({ kind: 'without_delay' })
  })

  it('marks a report ready, then filed with the goAML reference the officer enters, through a filing', async () => {
    const [draft] = await reportsOf(h.as('officer'), { dealId: h.seed.deals.creekVista })
    if (!draft) throw new Error('no draft')
    expect((await markReportReady(h.as('officer'), { reportId: draft.id })).report.status).toBe('ready')
    expect(await code(markReportFiled(h.as('officer'), { reportId: draft.id, goamlReference: ' ', filedOn: '2026-12-09' }))).toBe('invalid_input')
    /* An owner can read reports but cannot file one. */
    expect(await code(markReportFiled(h.as('owner'), { reportId: draft.id, goamlReference: 'DEMO-GOAML-REF-1', filedOn: '2026-12-09' }))).toBe('not_permitted')
    const { filing } = await markReportFiled(h.as('officer'), { reportId: draft.id, goamlReference: 'DEMO-GOAML-REF-1', filedOn: '2026-12-09' })
    expect(filing).toMatchObject({ reportId: draft.id, filedBy: 'user-demo-officer', goamlReference: 'DEMO-GOAML-REF-1' })
    const [filed] = await reportsOf(h.as('officer'), { id: draft.id })
    expect(filed).toMatchObject({ status: 'filed', goamlReference: 'DEMO-GOAML-REF-1', filedBy: 'user-demo-officer' })
    expect((await queueForOfficer(h.as('officer'))).some((entry) => entry.kind === 'report' && entry.reportId === draft.id)).toBe(false)
    /* A filed report cannot be changed. */
    await expect(markReportReady(h.as('officer'), { reportId: draft.id })).rejects.toThrow()
  })
})

describe('risk and decisions', () => {
  it('stores an assessment with factors, weights and evidence event ids', async () => {
    const assessments = await h.as('officer').store.riskAssessments.list(REALTY, { subjectId: h.seed.parties.highRiskBuyer })
    const latest = assessments[assessments.length - 1]
    expect(latest).toMatchObject({ rating: 'high', subjectType: 'party' })
    expect(latest?.score).toBeGreaterThanOrEqual(60)
    expect(latest?.factors.map((factor) => factor['factorId']).sort()).toEqual(['re.financial_profile_mismatch', 're.funds_not_traceable', 're.non_face_to_face', 're.non_resident'])
    for (const factor of latest?.factors ?? []) {
      expect(factor.weight).toBeGreaterThan(0)
      expect(factor.reason.length).toBeGreaterThan(0)
    }
    const withEvidence = latest?.factors.find((factor) => factor['factorId'] === 're.non_resident')
    expect(withEvidence?.evidenceEventId).toMatch(/^[0-9a-f]{64}$/)
    expect(await code(assessPartyRisk(h.as('agent'), { partyId: h.seed.parties.highRiskBuyer }))).toBe('not_permitted')
  })

  it('lets only an officer or deputy decide', async () => {
    const input = { subjectType: 'deal', subjectId: h.seed.deals.highRisk, decision: 'decline', reason: 'Demo reason.' } as const
    for (const persona of ['agent', 'viewer', 'owner', 'developer-owner', 'platform-admin'] as const) {
      expect(await code(recordDecision(h.as(persona), input)), persona).toBe('not_permitted')
    }
    expect(await code(recordDecision(h.as('officer'), { ...input, reason: '' }))).toBe('invalid_input')
    const { decision } = await recordDecision(h.as('deputy'), input)
    expect(decision.officerUserId).toBe('user-demo-deputy')
    expect((await dealStatusForAgent(h.as('agent'), { dealId: h.seed.deals.highRisk })).status).toBe('declined')
  })

  it('refuses "proceed" for a high rating until an enhanced check is recorded', async () => {
    const subject = { subjectType: 'deal', subjectId: h.seed.deals.highRisk, reason: 'Demo reason.' } as const
    const blocked = await recordDecision(h.as('officer'), { ...subject, decision: 'proceed' }).catch((error: unknown) => error)
    expect(blocked).toBeInstanceOf(UseCaseError)
    expect((blocked as UseCaseError).code).toBe('blocked')
    expect((blocked as UseCaseError).details.join(' ')).toMatch(/enhanced/i)
    expect(await code(recordDecision(h.as('officer'), { ...subject, decision: 'proceed_after_enhanced_checks' }))).toBe('blocked')

    expect(await code(recordEnhancedCheck(h.as('agent'), { subjectType: 'party', subjectId: h.seed.parties.highRiskBuyer, measure: 'm', finding: 'f' }))).toBe('not_permitted')
    await recordEnhancedCheck(h.as('officer'), { subjectType: 'party', subjectId: h.seed.parties.highRiskBuyer, measure: 'Demo: obtained source of wealth documents', finding: 'Demo: consistent with the purchase.' })
    /* Still not plain "proceed": the rating is high, so the decision on offer is the enhanced one. */
    expect(await code(recordDecision(h.as('officer'), { ...subject, decision: 'proceed' }))).toBe('blocked')
    /* A high rating also asks for the source of wealth, verified. The blocker says so. */
    const wealthMissing = await recordDecision(h.as('officer'), { ...subject, decision: 'proceed_after_enhanced_checks' }).catch((error: unknown) => error)
    expect((wealthMissing as UseCaseError).details.join(' ')).toMatch(/One item is missing/)
    const { sourceOfFunds: wealth } = await submitSourceOfFunds(h.as('officer'), { partyId: h.seed.parties.highRiskBuyer, dealId: h.seed.deals.highRisk, kind: 'wealth', sourceType: 'business_income', description: 'Demo: sale of a business.' })
    await verifySourceOfFunds(h.as('officer'), { sourceOfFundsId: wealth.id, note: 'Demo: documents seen.' })
    const { decision } = await recordDecision(h.as('officer'), { ...subject, decision: 'proceed_after_enhanced_checks' })
    expect(decision).toMatchObject({ decision: 'proceed_after_enhanced_checks', officerUserId: 'user-demo-officer' })
    expect((await dealStatusForAgent(h.as('agent'), { dealId: h.seed.deals.highRisk })).status).toBe('cleared')
  })

  it('refuses "proceed" while a possible match is undecided or checks are missing, and names the blockers', async () => {
    const marina = await recordDecision(h.as('officer'), { subjectType: 'deal', subjectId: h.seed.deals.marinaGate, decision: 'proceed', reason: 'Demo.' }).catch((error: unknown) => error)
    expect((marina as UseCaseError).code).toBe('blocked')
    expect((marina as UseCaseError).details.join(' ')).toMatch(/possible match/i)
    const harbour = await recordDecision(h.as('officer'), { subjectType: 'deal', subjectId: h.seed.deals.harbourRow, decision: 'proceed', reason: 'Demo.' }).catch((error: unknown) => error)
    expect((harbour as UseCaseError).code).toBe('blocked')
    expect((harbour as UseCaseError).details.join(' ')).toMatch(/missing/i)
  })
})

describe('the officer queue', () => {
  it('orders by deadline: without delay, then dated, then not confirmed, then the rest', async () => {
    const queue = await queueForOfficer(h.as('officer'))
    const kinds = queue.map((item) => item.deadline.kind)
    const rank = { without_delay: 0, due: 1, not_confirmed: 2, none: 3 } as const
    expect([...kinds].sort((a, b) => rank[a] - rank[b])).toEqual(kinds)
    expect(queue[0]).toMatchObject({ kind: 'report', reportType: 'STR', deadline: { kind: 'without_delay' } })
    const dated = queue.find((item) => item.deadline.kind === 'due')
    expect(dated).toMatchObject({ kind: 'report', reportType: 'PNMR' })
    if (dated?.deadline.kind !== 'due') throw new Error('no dated item')
    /* Decided on 3 December 2026 (a Thursday), so due on 10 December: one business day after the test clock. */
    expect(dated.deadline).toMatchObject({ kind: 'due', dueOn: '2026-12-10', businessDaysRemaining: 1 })
    expect(queue.find((item) => item.kind === 'identity_failed')).toMatchObject({ community: 'Harbour Row', unit: '12', deadline: { kind: 'none' } })
    expect(queue.find((item) => item.kind === 'decision_needed' && item.dealId === h.seed.deals.highRisk)).toMatchObject({ rating: 'high', partyName: 'Demo Buyer Novak' })
  })

  it('counts overdue business days as negative', async () => {
    const later = await seededHarness()
    later.now = new Date('2026-12-15T06:00:00.000Z')
    const dated = (await queueForOfficer(later.as('officer'))).find((item) => item.deadline.kind === 'due')
    expect(dated?.deadline).toMatchObject({ businessDaysRemaining: -3 })
  })

  it('is open to the owner to read and closed to everyone outside compliance', async () => {
    expect((await queueForOfficer(h.as('owner'))).length).toBeGreaterThan(0)
    for (const persona of ['agent', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      expect(await code(queueForOfficer(h.as(persona))), persona).toBe('not_permitted')
    }
  })
})

describe('isolation between organisations', () => {
  it('shows Demo Realty nothing of Demo Estates, and the other way round', async () => {
    const estates = DEMO_ORGS.estates.id
    const officer = h.as('officer')
    expect(await officer.store.deals.list(estates)).toEqual([])
    expect(await officer.store.reports.list(officer.caller as never, estates)).toEqual([])
    expect(await officer.store.events.list(officer.caller as never, estates)).toEqual([])
    expect(await code(dealStatusForAgent(h.as('agent'), { dealId: h.seed.deals.estates }))).toBe('not_found')
    await expect(officer.store.deals.insert(estates, { sector: 'x', type: 'sale', emirate: null, community: null, unit: null, permitOrTitleReference: null, tenure: 'unknown', priceAed: null, status: 'open', agentUserId: null })).rejects.toBeInstanceOf(OrgAccessError)

    const other = h.asUser('user-demo-estates-agent')
    expect((await dealsForAgent(other)).map((view) => view.community)).toEqual(['Demo Bay'])
    expect(await other.store.deals.list(REALTY)).toEqual([])
    /* Pointing a Realty person's context at Estates gets nothing either. */
    expect(() => h.as('officer', estates)).toThrow('Not permitted')
  })

  it('lets the managed officer work the client they are named for, and no other', async () => {
    const clients = await clientsForDesk(h.as('managed-officer'))
    expect(clients).toEqual([{ orgId: DEMO_ORGS.estates.id, name: 'Demo Estates', namedAsOfficer: true, packId: 'ae.real_estate', waiting: 1, urgent: 0 }])
    const queue = await queueForOfficer(h.as('managed-officer', DEMO_ORGS.estates.id))
    expect(queue).toMatchObject([{ kind: 'report', reportType: 'REAR', community: 'Demo Bay' }])
    expect(await code(queueForOfficer(h.as('managed-officer', REALTY)))).toBe('not_found')
    expect(await code(clientsForDesk(h.as('officer')))).toBe('not_permitted')
  })

  it('gives the platform admin names and counts, and no officer-only content', async () => {
    const orgs = await organisationsForPlatform(h.as('platform-admin'))
    expect(orgs.map((org) => org.name)).toEqual(['Demo Audit and Accounting', 'Demo Compliance Desk', 'Demo Corporate Services', 'Demo Developments', 'Demo Estates', 'Demo Gold and Gems', 'Demo Platform', 'Demo Realty'])
    expect(await code(organisationsForPlatform(h.as('owner')))).toBe('not_permitted')
    const admin = h.as('platform-admin')
    expect(await admin.store.reports.list(admin.caller as never, REALTY)).toEqual([])
    expect(await admin.store.deals.list(REALTY)).toEqual([])
  })
})

describe('buyer files and the developer', () => {
  it('shows the developer the two shared files, verified against their manifests', async () => {
    const files = await sharedFilesForDeveloper(h.as('developer-owner'))
    expect(files).toHaveLength(2)
    expect(files.every((file) => file.intact)).toBe(true)
    expect(files.map((file) => [file.summary?.community, file.summary?.unit, file.summary?.status]).sort()).toEqual([
      ['Creek Vista', '702', 'cleared'],
      ['Marina Gate 2', '1203', 'cleared'],
    ])
    expect(JSON.stringify(files)).not.toMatch(/REAR|report|match/i)
    expect(await code(sharedFilesForDeveloper(h.as('agent')))).toBe('not_permitted')
  })

  it('refuses a file whose stored content has changed', async () => {
    const [first] = await h.system.sharesTo(DEMO_ORGS.developments.id)
    if (!first) throw new Error('no share')
    await h.gateways.storage.put({ path: `${first.file.storagePath}/summary.json`, bytes: new TextEncoder().encode('{"buyer":"Someone else"}') })
    const files = await sharedFilesForDeveloper(h.as('developer-member'))
    expect(files.find((file) => file.fileId === first.file.id)).toMatchObject({ intact: false, summary: null })
  })
})

describe('retention', () => {
  it('is null until an event starts the period, then runs from the latest event', async () => {
    const subject = { subjectType: 'deal', subjectId: h.seed.deals.cleared } as const
    expect((await recomputeRetention(h.as('officer'), subject)).retainUntil).toBeNull()
    const first = await recordRetentionEvent(h.as('officer'), { ...subject, kind: 'occasional_transaction_completed', occurredOn: '2026-12-01' })
    expect(first.retention.retainUntil).toBe('2031-12-01')
    const second = await recordRetentionEvent(h.as('officer'), { ...subject, kind: 'inspection_completed', occurredOn: '2028-03-15' })
    expect(second.retention.retainUntil).toBe('2033-03-15')
    expect(second.retention.underLegalHold).toBe(false)
    expect(await code(recomputeRetention(h.as('agent'), subject))).toBe('not_permitted')
  })
})
