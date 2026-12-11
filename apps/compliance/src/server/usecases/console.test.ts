/** The console's read use-cases, the hold decision and screening again after a list change. */
import { buildSnapshot, DEMO_LIST_ENTRIES, DEMO_LIST_ID, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  dealForDecision,
  dealStatusForAgent,
  decisionsForOfficer,
  eventsForOfficer,
  EVENTS_PAGE_SIZE,
  markReportFiled,
  markReportReady,
  matchesForOfficer,
  matchForReview,
  monitoringForOfficer,
  partiesForOfficer,
  partyForOfficer,
  queueForOfficer,
  recordDecision,
  recordEnhancedCheck,
  recordMatchDecision,
  recordPayment,
  reportForOfficer,
  reportsForOfficer,
  reportSubjects,
  rescreenParties,
  submitSourceOfFunds,
  UseCaseError,
  verifySourceOfFunds,
  createDeal,
  addParty,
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

const OUTSIDERS = ['agent', 'agent-2', 'viewer', 'developer-owner', 'platform-admin'] as const

describe('who may read the console', () => {
  it('refuses everyone outside compliance, on every read', async () => {
    for (const persona of OUTSIDERS) {
      const ctx = h.as(persona)
      expect(await code(matchesForOfficer(ctx)), persona).toBe('not_permitted')
      expect(await code(matchForReview(ctx, { partyId: h.seed.parties.palmCourtBuyer, listEntryReference: 'x' })), persona).toBe('not_permitted')
      expect(await code(partiesForOfficer(ctx)), persona).toBe('not_permitted')
      expect(await code(partyForOfficer(ctx, { partyId: h.seed.parties.highRiskBuyer })), persona).toBe('not_permitted')
      expect(await code(decisionsForOfficer(ctx)), persona).toBe('not_permitted')
      expect(await code(dealForDecision(ctx, { dealId: h.seed.deals.highRisk })), persona).toBe('not_permitted')
      expect(await code(reportsForOfficer(ctx)), persona).toBe('not_permitted')
      expect(await code(reportForOfficer(ctx, { reportId: 'x' })), persona).toBe('not_permitted')
      expect(await code(monitoringForOfficer(ctx)), persona).toBe('not_permitted')
      expect(await code(rescreenParties(ctx)), persona).toBe('not_permitted')
      expect(await code(eventsForOfficer(ctx)), persona).toBe('not_permitted')
    }
  })

  it('refuses a managed officer the console of a brokerage that has not assigned them, on every read and on screening again', async () => {
    /* Before the fix two reads answered with an empty list and "Screen again" ran for an organisation the person has no part in. */
    const ctx = h.as('managed-officer', REALTY)
    const calls: Record<string, () => Promise<unknown>> = {
      queueForOfficer: () => queueForOfficer(ctx),
      matchesForOfficer: () => matchesForOfficer(ctx),
      partiesForOfficer: () => partiesForOfficer(ctx),
      partyForOfficer: () => partyForOfficer(ctx, { partyId: h.seed.parties.highRiskBuyer }),
      decisionsForOfficer: () => decisionsForOfficer(ctx),
      dealForDecision: () => dealForDecision(ctx, { dealId: h.seed.deals.highRisk }),
      reportsForOfficer: () => reportsForOfficer(ctx),
      reportSubjects: () => reportSubjects(ctx),
      monitoringForOfficer: () => monitoringForOfficer(ctx),
      rescreenParties: () => rescreenParties(ctx),
      eventsForOfficer: () => eventsForOfficer(ctx),
    }
    for (const [name, call] of Object.entries(calls)) expect(await code(call()), name).toBe('not_found')
  })

  it('lets a managed officer who is assigned but not named read and prepare, and never offers them a decision', async () => {
    await h.host.store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: REALTY, userId: 'user-demo-managed-officer', namedAsOfficer: false })
    const ctx = h.as('managed-officer', REALTY)
    const match = (await matchesForOfficer(ctx)).waiting[0]
    expect((await matchForReview(ctx, { partyId: match?.partyId ?? '', listEntryReference: match?.listEntryReference ?? '' })).canDecide).toBe(false)
    expect((await dealForDecision(ctx, { dealId: h.seed.deals.highRisk })).canDecide).toBe(false)
    const draft = (await reportsForOfficer(ctx)).drafts[0]
    expect((await reportForOfficer(ctx, { reportId: draft?.id ?? '' })).canDecide).toBe(false)
    expect((await partyForOfficer(ctx, { partyId: h.seed.parties.highRiskBuyer })).canPrepare).toBe(true)
  })

  it('lets the owner read and not decide, and keeps one brokerage out of another', async () => {
    const owner = h.as('owner')
    expect((await matchesForOfficer(owner)).waiting.length).toBeGreaterThan(0)
    expect((await dealForDecision(owner, { dealId: h.seed.deals.highRisk })).canDecide).toBe(false)
    expect((await partyForOfficer(owner, { partyId: h.seed.parties.highRiskBuyer })).canPrepare).toBe(false)
    expect(await code(rescreenParties(owner))).toBe('not_permitted')
    expect(await code(dealForDecision(h.as('officer'), { dealId: h.seed.deals.estates }))).toBe('not_found')
  })
})

describe('match review', () => {
  it('lists waiting matches with the list in words and both records side by side', async () => {
    const officer = h.as('officer')
    const { waiting, decided } = await matchesForOfficer(officer)
    const palm = waiting.find((item) => item.partyId === h.seed.parties.palmCourtBuyer)
    expect(palm).toMatchObject({ partyName: 'Demo Buyer Lin', list: { kind: 'simulated' }, decision: null, deadline: { kind: 'not_confirmed', openQuestion: 64 }, deal: { community: 'Palm Court', unit: '310' } })
    expect(decided.some((item) => item.decision?.decision === 'partial' && item.decision.decidedBy.kind === 'person')).toBe(true)
    /* An owner under a company is shown with the customer it sits under. */
    const owner = waiting.find((item) => item.customer?.partyId === h.seed.parties.demoHoldings)
    expect(owner).toMatchObject({ list: { kind: 'demo' }, customer: { name: 'Demo Holdings Ltd' } })

    const review = await matchForReview(officer, { partyId: owner?.partyId ?? '', listEntryReference: owner?.listEntryReference ?? '' })
    expect(review.canDecide).toBe(true)
    const name = review.comparisons.find((row) => row.field === 'name')
    expect(name?.party).toBe('Victor Demo Petrov')
    expect(name?.entry).toContain('Viktor Demo Petrov')
    expect(['match', 'close']).toContain(name?.outcome)
    expect(review.comparisons.find((row) => row.field === 'date_of_birth')).toMatchObject({ party: null, entry: ['1968-07-21', '1968-07-12'], outcome: 'not_compared' })
    expect(review.consequences.length).toBeGreaterThan(0)
    for (const step of review.consequences) expect(step.source.kind).toBe('confirmed')
    expect(await code(matchForReview(officer, { partyId: owner?.partyId ?? '', listEntryReference: 'DEMO-NOT-THERE' }))).toBe('not_found')
  })

  it('puts a partial match in the queue as a report with the deadline the pack gives', async () => {
    const officer = h.as('officer')
    const palm = (await matchesForOfficer(officer)).waiting.find((item) => item.partyId === h.seed.parties.palmCourtBuyer)
    const { reportIds } = await recordMatchDecision(officer, await readEntry(officer, { partyId: palm?.partyId ?? '', listEntryReference: palm?.listEntryReference ?? '', decision: 'partial', reason: 'Demo reason.', dealId: h.seed.deals.palmCourt }))
    expect(reportIds.length).toBeGreaterThan(0)
    const queue = await queueForOfficer(officer)
    expect(queue.some((item) => item.kind === 'match_review' && item.partyId === h.seed.parties.palmCourtBuyer)).toBe(false)
    const item = queue.find((entry) => entry.kind === 'report' && reportIds.includes(entry.reportId))
    expect(item).toMatchObject({ kind: 'report', reportType: 'PNMR', community: 'Palm Court' })
    /* The day count is the pack's own: five business days from the suspension. */
    expect(item?.deadline).toMatchObject({ kind: 'due', businessDaysRemaining: 5 })
    const review = await matchForReview(officer, { partyId: palm?.partyId ?? '', listEntryReference: palm?.listEntryReference ?? '' })
    expect(review.history[0]).toMatchObject({ decision: 'partial', reason: 'Demo reason.' })
    expect(review.deadline).toEqual({ kind: 'none' })
  })
})

describe('party review', () => {
  it('shows every risk factor with its weight and its source, and the enhanced checks a high rating needs', async () => {
    const view = await partyForOfficer(h.as('officer'), { partyId: h.seed.parties.highRiskBuyer })
    expect(view.risk?.rating).toBe('high')
    expect(view.risk?.factors.length).toBeGreaterThan(1)
    for (const factor of view.risk?.factors ?? []) {
      expect(factor.weight).toBeGreaterThan(0)
      expect(factor.reason.length).toBeGreaterThan(0)
      expect(factor.source, factor.factorId).not.toBeNull()
    }
    expect(view.identity.state).toBe('passed')
    expect(view.identity.checks[0]?.simulated).toBe(true)
    expect(view.funds[0]).toMatchObject({ kind: 'funds', verifiedBy: { kind: 'person', name: 'Sara Demo' } })
    expect(view.screenings.some((row) => row.list.kind === 'pack')).toBe(true)
    /* The pack's lists were screened by the simulated provider, the demo list here: each row says which. */
    for (const row of view.screenings) {
      if (row.list.kind === 'pack') expect(row).toMatchObject({ byProvider: true, simulated: true })
      if (row.list.kind === 'demo') expect(row).toMatchObject({ byProvider: false, simulated: false })
    }
    expect(view.enhanced).toMatchObject({ required: true, recorded: [] })
    expect(view.enhanced.rule?.source.kind).toBe('confirmed')
    expect(view.enhanced.measures).toEqual([expect.objectContaining({ checkId: 'source_of_wealth', done: false })])
    expect(view.missing.some((item) => /source of wealth/i.test(item.text))).toBe(true)
    expect(view.events.length).toBeGreaterThan(3)
  })

  it('draws the ownership tree of a company with its traced owners', async () => {
    const view = await partyForOfficer(h.as('officer'), { partyId: h.seed.parties.demoHoldings })
    expect(view.ownership?.tree.children.map((child) => [child.name, child.ownershipPercent, child.beneficialOwner])).toEqual([
      ['Victor Demo Petrov', 60, true],
      ['Amira Demo Saleh', 40, true],
    ])
    expect(view.ownership?.thresholdPercent).toBe(25)
    expect(view.matches.some((match) => match.partyName === 'Victor Demo Petrov')).toBe(true)
    expect(view.enhanced.required).toBe(false)
    const rows = await partiesForOfficer(h.as('officer'))
    expect(rows.find((row) => row.partyId === h.seed.parties.demoHoldings)).toMatchObject({ matchesWaiting: 1, kind: 'company', side: 'buyer' })
    expect(rows.find((row) => row.partyId === h.seed.parties.harbourRowBuyer)?.identity).toBe('failed')
    /* Owners are reached through their company, not listed as customers. */
    expect(rows.some((row) => row.name === 'Victor Demo Petrov')).toBe(false)
  })
})

describe('deal decisions', () => {
  it('gives the recommendation and the blockers, and lifts them as the officer records the checks', async () => {
    const officer = h.as('officer')
    const dealId = h.seed.deals.highRisk
    const before = await dealForDecision(officer, { dealId })
    expect(before).toMatchObject({ rating: 'high', recommendation: 'blocked', ready: true, canDecide: true })
    expect(before.blockerList.map((item) => item.kind)).toEqual(expect.arrayContaining(['high_rating_needs_enhanced_checks', 'cdd_incomplete']))
    for (const blocker of before.blockerList) expect(blocker.source.kind).toBe('confirmed')
    expect(before.mayChoose).toEqual(['decline', 'exit_relationship'])
    expect(await code(recordDecision(officer, { subjectType: 'deal', subjectId: dealId, decision: 'proceed_after_enhanced_checks', reason: 'Demo reason.' }))).toBe('blocked')

    await recordEnhancedCheck(officer, { subjectType: 'party', subjectId: h.seed.parties.highRiskBuyer, measure: 'Demo measure', finding: 'Demo finding' })
    const middle = await dealForDecision(officer, { dealId })
    expect(middle.blockerList.map((item) => item.kind)).toEqual(['cdd_incomplete'])
    expect(middle.partyDetail[0]).toMatchObject({ enhancedChecks: 1, rating: 'high', missing: 1 })

    const { sourceOfFunds } = await submitSourceOfFunds(officer, { partyId: h.seed.parties.highRiskBuyer, dealId, kind: 'wealth', sourceType: 'business_income', description: 'Demo: sale of a business.' })
    await verifySourceOfFunds(officer, { sourceOfFundsId: sourceOfFunds.id, note: 'Demo: documents seen.' })
    const after = await dealForDecision(officer, { dealId })
    expect(after).toMatchObject({ recommendation: 'may_proceed_after_enhanced_checks', blockers: 0 })
    expect(after.mayChoose[0]).toBe('proceed_after_enhanced_checks')
    expect((await partyForOfficer(officer, { partyId: h.seed.parties.highRiskBuyer })).enhanced.measures[0]?.done).toBe(true)

    const list = await decisionsForOfficer(officer)
    expect(list.waiting.find((item) => item.deal.dealId === dealId)).toMatchObject({ ready: true, recommendation: 'may_proceed_after_enhanced_checks' })
    expect(list.recorded.map((item) => item.decision)).toEqual(expect.arrayContaining(['proceed', 'decline']))
    expect(list.recorded[0]?.officer).toEqual({ kind: 'person', name: 'Sara Demo' })
  })

  it('keeps the source of wealth an officer records away from everyone outside compliance', async () => {
    /* Source of wealth is an enhanced measure for a high rating (the pack's enhanced checks), so its presence would tell an agent the rating. */
    const officer = h.as('officer')
    const partyId = h.seed.parties.highRiskBuyer
    const { sourceOfFunds } = await submitSourceOfFunds(officer, { partyId, dealId: h.seed.deals.highRisk, kind: 'wealth', sourceType: 'business_income', description: 'Demo: sale of a business.' })
    await verifySourceOfFunds(officer, { sourceOfFundsId: sourceOfFunds.id, note: 'Demo: documents seen.' })
    const officerSees = await officer.store.events.list(officer.caller as never, REALTY, { subjectId: partyId })
    expect(officerSees.filter((event) => event.kind.startsWith('source_of_wealth')).length).toBe(2)
    for (const persona of ['agent', 'viewer'] as const) {
      const ctx = h.as(persona)
      const events = await ctx.store.events.list(ctx.caller as never, REALTY, { subjectId: partyId })
      expect(events.some((event) => /wealth/i.test(`${event.kind} ${event.summary}`)), persona).toBe(false)
      expect((await ctx.store.sourceOfFunds.list(REALTY, { partyId })).some((row) => row.kind === 'wealth'), persona).toBe(false)
      expect(await ctx.store.sourceOfFunds.get(REALTY, sourceOfFunds.id), persona).toBeNull()
    }
  })

  it('records a hold with its reason, keeps the deal with the officer and tells nobody else', async () => {
    const officer = h.as('officer')
    const dealId = h.seed.deals.highRisk
    expect(await code(recordDecision(officer, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: '  ' }))).toBe('invalid_input')
    expect(await code(recordDecision(h.as('owner'), { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo.' }))).toBe('not_permitted')
    expect(await code(recordDecision(h.as('agent'), { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo.' }))).toBe('not_permitted')

    const { decision } = await recordDecision(officer, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason: waiting for documents.' })
    expect(decision).toMatchObject({ decision: 'hold', reason: 'Demo reason: waiting for documents.', officerUserId: 'user-demo-officer' })
    expect((await h.host.store.deals.get(REALTY, dealId))?.status).toBe('on_hold')
    expect((await dealStatusForAgent(h.as('agent'), { dealId })).status).toBe('with_compliance')
    const agent = h.as('agent')
    /* Hardening, 10 December 2026: the agent's own store never reads on_hold in local mode either (core status-holds.ts). */
    expect((await agent.store.deals.get(REALTY, dealId))?.status).not.toBe('on_hold')
    expect(await agent.store.deals.list(REALTY, { status: 'on_hold' })).toEqual([])
    expect((await officer.store.deals.get(REALTY, dealId))?.status).toBe('on_hold')
    const seen = await agent.store.events.list(agent.caller as never, REALTY, { subjectId: dealId })
    expect(seen.some((event) => /hold/i.test(`${event.kind} ${event.summary}`))).toBe(false)

    const item = (await queueForOfficer(officer)).find((entry) => entry.kind === 'decision_needed' && entry.dealId === dealId)
    expect(item).toMatchObject({ onHold: true })
    const view = await dealForDecision(officer, { dealId })
    expect(view).toMatchObject({ onHold: true })
    expect(view.history[0]).toMatchObject({ decision: 'hold', reason: 'Demo reason: waiting for documents.' })
    /* A hold decides nothing: the officer can still decline afterwards. */
    await recordDecision(officer, { subjectType: 'deal', subjectId: dealId, decision: 'decline', reason: 'Demo reason.' })
    expect((await dealStatusForAgent(h.as('agent'), { dealId })).status).toBe('declined')
    expect((await decisionsForOfficer(officer)).waiting.some((entry) => entry.deal.dealId === dealId)).toBe(false)
  })
})

describe('reports', () => {
  it('shows the draft the engine made for cash on a freehold deal, with "deadline not confirmed"', async () => {
    const officer = h.as('officer')
    const { deal } = await createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Test Court', unit: '9', tenure: 'freehold', priceAed: 900_000 })
    const { party } = await addParty(h.as('agent'), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Test' })
    const before = (await reportsForOfficer(officer)).drafts.length
    const answer = await recordPayment(h.as('agent'), { dealId: deal.id, payerPartyId: party.id, method: 'cash', amountAed: 60_000, paidOn: '2026-12-09' })
    expect(Object.keys(answer)).toEqual(['payment'])

    const { drafts } = await reportsForOfficer(officer)
    expect(drafts.length).toBe(before + 1)
    const draft = drafts.find((item) => item.deal?.dealId === deal.id)
    expect(draft).toMatchObject({ type: 'REAR', status: 'draft', raisedBy: 'engine_trigger', deadline: { kind: 'not_confirmed', openQuestion: 4 } })

    const view = await reportForOfficer(officer, { reportId: draft?.id ?? '' })
    expect(view.triggers[0]).toMatchObject({ triggerId: 'rear.cash' })
    expect(view.triggers[0]?.source?.kind).toBe('confirmed')
    expect(view.deadlineSource).toBeNull()
    expect(view.record.payments).toEqual([expect.objectContaining({ method: 'cash', amountAed: 60_000, inTrigger: true, payer: 'Demo Buyer Test' })])
    expect(view.record.deal).toMatchObject({ tenure: 'freehold', priceAed: 900_000 })
    expect(view.gapList.length).toBeGreaterThan(0)
    expect(view.filing).toBeNull()
    expect(await code(reportForOfficer(officer, { reportId: 'no-such-report' }))).toBe('not_found')
  })

  it('moves a report from draft to ready to filed only when the officer says so', async () => {
    const officer = h.as('officer')
    const seeded = await reportsForOfficer(officer)
    const draft = seeded.drafts.find((item) => item.deal?.dealId === h.seed.deals.creekVista)
    expect(draft?.type).toBe('REAR')
    expect(seeded.drafts.some((item) => item.type === 'STR' && item.raisedBy === 'officer_decision' && item.deadline.kind !== 'none')).toBe(true)
    const pnmr = seeded.drafts.find((item) => item.type === 'PNMR')
    expect(pnmr?.deadline.kind).toBe('due')
    expect((await reportForOfficer(officer, { reportId: pnmr?.id ?? '' })).deadlineSource).not.toBeNull()

    await markReportReady(officer, { reportId: draft?.id ?? '' })
    expect((await reportsForOfficer(officer)).ready.map((item) => item.id)).toContain(draft?.id)
    expect(await code(markReportFiled(h.as('owner'), { reportId: draft?.id ?? '', goamlReference: 'DEMO-REF-1', filedOn: '2026-12-09' }))).toBe('not_permitted')
    await markReportFiled(officer, { reportId: draft?.id ?? '', goamlReference: 'DEMO-REF-1', filedOn: '2026-12-09' })
    const after = await reportsForOfficer(officer)
    expect(after.filed.find((item) => item.id === draft?.id)).toMatchObject({ status: 'filed', deadline: { kind: 'none' } })
    const view = await reportForOfficer(officer, { reportId: draft?.id ?? '' })
    expect(view.filing).toMatchObject({ goamlReference: 'DEMO-REF-1', filedBy: { kind: 'person', name: 'Sara Demo' } })
    expect(view.events.map((event) => event.summary)).toEqual(expect.arrayContaining(['REAR marked ready to file', 'REAR marked as filed by the officer']))
  })
})

describe('monitoring', () => {
  it('shows nothing behind while the lists have not changed', async () => {
    const view = await monitoringForOfficer(h.as('officer'))
    expect(view.ownScreening).toBe(true)
    expect(view.lists).toEqual([expect.objectContaining({ listId: DEMO_LIST_ID, list: { kind: 'demo' }, behind: 0 })])
    expect(view.lists[0]?.upToDate).toBeGreaterThan(3)
    expect(view.rows.filter((row) => row.behind)).toEqual([])
    expect(view.rule?.source.kind).toBe('confirmed')
    /* The lists the pack requires that no version is held for are named, with the open question about their source. */
    expect(view.notWatched).toEqual([
      { listId: 'ae_terrorist_lists', name: 'UAE terrorist lists', openQuestion: 7 },
      { listId: 'unsc_consolidated', name: 'UN Security Council consolidated sanctions list', openQuestion: 63 },
    ])
    expect(await rescreenParties(h.as('officer'))).toEqual({ lists: 1, screened: 0, newMatches: 0, changedMatches: 0 })
  })

  it('screens again after a list changes, and brings a new match to the officer', async () => {
    const officer = h.as('officer')
    const changed = buildSnapshot({
      listId: DEMO_LIST_ID,
      sourceUrl: null,
      fetchedAt: '2026-12-09T05:00:00.000Z',
      entries: [...DEMO_LIST_ENTRIES, { ref: 'DEMO-LIST-0099', kind: 'individual', names: ['Demo Buyer Rahman'] }],
    })
    h.gateways.lists = { snapshots: async () => [changed] }

    const behind = await monitoringForOfficer(officer)
    expect(behind.lists[0]?.behind).toBeGreaterThan(3)
    expect(behind.lists[0]?.upToDate).toBe(0)
    expect(behind.rows.every((row) => row.behind)).toBe(true)

    const waitingBefore = (await matchesForOfficer(officer)).waiting.length
    const result = await rescreenParties(officer)
    expect(result.screened).toBe(behind.lists[0]?.behind)
    expect(result.newMatches).toBe(1)

    const after = await monitoringForOfficer(officer)
    expect(after.lists[0]).toMatchObject({ behind: 0, upToDate: result.screened })
    const row = after.rows.find((item) => item.partyId === h.seed.parties.creekVistaBuyer)
    expect(row).toMatchObject({ behind: false, newMatches: [{ listEntryReference: 'DEMO-LIST-0099', entryName: 'Demo Buyer Rahman' }] })
    /* The call already made on another match carried over: it is not new. */
    expect(after.rows.reduce((sum, item) => sum + item.newMatches.length, 0)).toBe(1)
    expect((await matchesForOfficer(officer)).waiting.length).toBe(waitingBefore + 1)
    expect((await queueForOfficer(officer)).some((item) => item.kind === 'match_review' && item.listEntryReference === 'DEMO-LIST-0099')).toBe(true)

    /* The agent can see that a screening ran again, and nothing about what it found. */
    const agent = h.as('agent')
    const seen = (await agent.store.events.list(agent.caller as never, REALTY, { subjectId: h.seed.parties.creekVistaBuyer })).map((event) => event.kind)
    expect(seen).toContain('screening.rerun')
    expect(seen).not.toContain('screening.possible_match')
    /* Running it twice screens nobody twice. */
    expect((await rescreenParties(officer)).screened).toBe(0)
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  })
})

describe('audit log', () => {
  it('returns the chain newest first with its verification, and filters it', async () => {
    const officer = h.as('officer')
    const view = await eventsForOfficer(officer)
    expect(view.chain).toMatchObject({ ok: true, firstBrokenSeq: null, reason: null })
    expect(view.chain.events).toBe(view.matching)
    expect(view.events.length).toBe(EVENTS_PAGE_SIZE)
    expect(view.events[0]?.seq).toBe(view.chain.events)
    expect(view.pages).toBe(Math.ceil(view.matching / EVENTS_PAGE_SIZE))
    expect(view.subjectTypes.map((item) => item.value)).toEqual(expect.arrayContaining(['deal', 'party', 'report']))

    const reports = await eventsForOfficer(officer, { subjectType: 'report' })
    expect(reports.matching).toBeGreaterThan(0)
    expect(reports.events.every((event) => event.subjectType === 'report' && event.officerOnly)).toBe(true)
    const open = await eventsForOfficer(officer, { visibility: 'everyone' })
    expect(open.events.every((event) => !event.officerOnly)).toBe(true)
    const hidden = await eventsForOfficer(officer, { visibility: 'officer_only' })
    expect(open.matching + hidden.matching).toBe(view.matching)
    const links = await eventsForOfficer(officer, { actor: 'links' })
    expect(links.events.every((event) => event.actor.kind === 'link')).toBe(true)
    const last = await eventsForOfficer(officer, { page: 9999 })
    expect(last.page).toBe(last.pages)
    expect(last.events[last.events.length - 1]?.seq).toBe(1)
    expect(await code(eventsForOfficer(officer, { visibility: 'nope' as never }))).toBe('invalid_input')
  })

  it('says where the chain breaks when a stored event was changed', async () => {
    const officer = h.as('officer')
    const all = (await h.host.store.events.list(officer.caller as never, REALTY)) as EventRecord[]
    expect(all.length).toBeGreaterThan(10)
    const broken = { ...officer, store: { ...officer.store, events: { ...officer.store.events, verify: async () => ({ ok: false, firstBrokenIndex: 4, reason: 'Hash does not match the event content' }) } } }
    const view = await eventsForOfficer(broken)
    expect(view.chain).toMatchObject({ ok: false, firstBrokenSeq: all[4]?.seq, reason: 'Hash does not match the event content' })
  })
})
