// Tests added by the independent review. Each one would have caught a defect
// found in the first build, or pins an edge case the first tests left open.
// All data is fake: names contain "Demo".

import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { aeRealEstate } from '../sectors/ae-real-estate'
import { addBusinessDays, addYears, businessDaysBetween, isBusinessDay } from './businessDays'
import { cddCompleteness } from './cdd'
import { cleanIndividual, company, deal, DEMO_COUNTRY_LIST, owns, payment, person } from './fixtures'
import { traceOwnership } from './ownership'
import { blockersVisibleToAll, canProceed } from './proceed'
import type { ProceedSubject } from './proceed'
import { requiredReports } from './reports'
import { retentionUntil } from './retention'
import { assessmentVisibleToAll, assessRisk } from './risk'
import { evaluateTriggers } from './triggers'
import type { OfficerDecision, PartyGraph, PaymentInput } from './types'

const pack = aeRealEstate
const context = { highRiskCountries: DEMO_COUNTRY_LIST }
const firedIds = (payments: PaymentInput[], overrides = {}): string[] =>
  evaluateTriggers(deal(overrides), payments, pack, context).fired.map((trigger) => trigger.triggerId)
const gapCodes = (payments: PaymentInput[], overrides = {}): string[] =>
  evaluateTriggers(deal(overrides), payments, pack, context).gaps.map((gap) => gap.code)

describe('evaluateTriggers: cash threshold edges', () => {
  it('fires at exactly AED 55,000 and not at AED 54,999.99', () => {
    expect(firedIds([payment({ method: 'cash', amountAed: 55_000 })])).toEqual(['rear.cash'])
    expect(firedIds([payment({ method: 'cash', amountAed: 54_999.99 })])).toEqual([])
  })

  it('adds cash in fils, so floating point cannot miss the threshold', () => {
    const tenths = Array.from({ length: 10 }, () => payment({ method: 'cash', amountAed: 5_500 }))
    expect(firedIds(tenths)).toEqual(['rear.cash'])
    const awkward = [payment({ method: 'cash', amountAed: 18_333.33 }), payment({ method: 'cash', amountAed: 18_333.33 }), payment({ method: 'cash', amountAed: 18_333.34 })]
    expect(firedIds(awkward)).toEqual(['rear.cash'])
    const short = [payment({ method: 'cash', amountAed: 18_333.33 }), payment({ method: 'cash', amountAed: 18_333.33 }), payment({ method: 'cash', amountAed: 18_333.33 })]
    expect(firedIds(short)).toEqual([])
  })

  it('counts only the cash in a mix of methods', () => {
    const mixed = [
      payment({ method: 'cash', amountAed: 30_000 }),
      payment({ method: 'bank_transfer', amountAed: 900_000 }),
      payment({ method: 'cheque', amountAed: 40_000 }),
      payment({ method: 'cash', amountAed: 24_999 }),
    ]
    expect(firedIds(mixed)).toEqual([])
    expect(firedIds([...mixed, payment({ method: 'cash', amountAed: 1 })])).toEqual(['rear.cash'])
  })

  it('adds cash across different payers on the same deal', () => {
    const split = [
      payment({ method: 'cash', amountAed: 20_000, payerPartyId: 'buyer' }),
      payment({ method: 'cash', amountAed: 20_000, payerPartyId: 'demo-uncle', thirdPartyPayer: true }),
      payment({ method: 'cash', amountAed: 15_000, payerPartyId: 'demo-friend', thirdPartyPayer: true }),
    ]
    const result = evaluateTriggers(deal(), split, pack, context)
    expect(result.fired.map((trigger) => trigger.triggerId)).toEqual(['rear.cash'])
    expect(result.fired[0]?.paymentIds).toEqual(split.map((item) => item.id))
  })

  it('ignores payments on another deal, for every trigger', () => {
    const elsewhere = [
      payment({ dealId: 'deal-2', method: 'cash', amountAed: 500_000 }),
      payment({ dealId: 'deal-2', method: 'virtual_asset', amountAed: 10 }),
      payment({ dealId: 'deal-2', virtualAssetConversion: 'to_virtual_asset' }),
      payment({ dealId: 'deal-2', originCountry: 'XX' }),
    ]
    const result = evaluateTriggers(deal(), elsewhere, pack, context)
    expect(result.fired).toEqual([])
    expect(result.gaps).toEqual([])
  })

  it('does not let a refund take cash under the threshold, and tells the officer', () => {
    const payments = [payment({ method: 'cash', amountAed: 60_000 }), payment({ id: 'refund-1', method: 'cash', amountAed: -10_000 })]
    const result = evaluateTriggers(deal(), payments, pack, context)
    expect(result.fired.map((trigger) => trigger.triggerId)).toEqual(['rear.cash'])
    expect(result.fired[0]?.paymentIds).not.toContain('refund-1')
    expect(result.gaps.map((gap) => gap.code)).toContain('cash_refund_not_netted')
  })

  it('does not fire on negative cash alone', () => {
    expect(firedIds([payment({ method: 'cash', amountAed: -80_000 })])).toEqual([])
  })

  it('reports an amount that is not a number and does not hide it', () => {
    const result = evaluateTriggers(deal(), [payment({ id: 'bad', method: 'cash', amountAed: Number.NaN })], pack, context)
    expect(result.fired).toEqual([])
    expect(result.gaps.map((gap) => gap.code)).toEqual(['payment_amount_invalid'])
    expect(result.gaps[0]?.text).toContain('bad')
  })

  it('counts a payment once when it is passed in twice', () => {
    const once = payment({ id: 'dup', method: 'cash', amountAed: 30_000 })
    const result = evaluateTriggers(deal(), [once, { ...once }], pack, context)
    expect(result.fired).toEqual([])
    expect(result.gaps.map((gap) => gap.code)).toContain('payment_repeated')
  })

  it('asks the officer to confirm the reading of "the amount" whenever cash is under the threshold, with or without a price', () => {
    for (const priceAed of [2_000_000, undefined]) {
      const result = evaluateTriggers(deal({ priceAed }), [payment({ method: 'cash', amountAed: 10_000 })], pack, context)
      expect(result.fired).toEqual([])
      const gap = result.gaps.find((candidate) => candidate.code === 'cash_amount_reading')
      expect(gap?.openQuestion).toBe(26)
    }
    // A deal known to be worth less than the threshold is clear under both readings.
    expect(gapCodes([payment({ method: 'cash', amountAed: 10_000 })], { priceAed: 40_000 })).toEqual([])
  })

  it('carries open question 26 on the fired cash trigger too', () => {
    const fired = evaluateTriggers(deal(), [payment({ method: 'cash', amountAed: 55_000 })], pack, context).fired[0]
    expect(fired?.gaps.map((gap) => gap.openQuestion)).toEqual([3, 4, 26])
    expect(fired?.deadline).toBeNull()
    expect(fired?.dueOn).toBeNull()
    expect(fired?.deadlineConfirmed).toBe(false)
  })
})

describe('evaluateTriggers: tenure and virtual assets', () => {
  const cash = (): PaymentInput => payment({ method: 'cash', amountAed: 90_000 })
  const crypto = (): PaymentInput => payment({ method: 'virtual_asset', amountAed: 0.01 })

  it('fires on a virtual asset payment of a tiny amount, and of zero', () => {
    expect(firedIds([crypto()])).toEqual(['rear.virtual_asset_payment'])
    expect(firedIds([payment({ method: 'virtual_asset', amountAed: 0 })])).toEqual(['rear.virtual_asset_payment'])
  })

  it('fires on funds converted to a virtual asset as well as from one', () => {
    expect(firedIds([payment({ virtualAssetConversion: 'to_virtual_asset' })])).toEqual(['rear.virtual_asset_conversion'])
    expect(firedIds([payment({ virtualAssetConversion: 'from_virtual_asset' })])).toEqual(['rear.virtual_asset_conversion'])
    expect(firedIds([payment({ virtualAssetConversion: 'none' })])).toEqual([])
  })

  it('fires nothing for leasehold or other tenure', () => {
    for (const tenure of ['leasehold', 'other'] as const) {
      const result = evaluateTriggers(deal({ tenure }), [cash(), crypto(), payment({ virtualAssetConversion: 'to_virtual_asset' })], pack, context)
      expect(result.fired).toEqual([])
      expect(result.gaps).toEqual([])
    }
  })

  it('treats unknown tenure as freehold and says so on every trigger', () => {
    const result = evaluateTriggers(deal({ tenure: 'unknown' }), [cash(), crypto()], pack, context)
    expect(result.fired.map((trigger) => trigger.triggerId)).toEqual(['rear.cash', 'rear.virtual_asset_payment'])
    for (const fired of result.fired) expect(fired.gaps.map((gap) => gap.code)).toContain('tenure_unknown')
  })

  it('keeps the tenure gap when unknown tenure meets cash under the threshold', () => {
    expect(gapCodes([payment({ method: 'cash', amountAed: 10_000 })], { tenure: 'unknown' })).toEqual(['tenure_unknown', 'cash_amount_reading'])
  })

  it('returns no triggers and no gaps with no payments', () => {
    expect(evaluateTriggers(deal(), [], pack, context)).toEqual({ fired: [], gaps: [] })
  })

  it('keeps the order of the pack and of the input, whatever order payments arrive in', () => {
    const a = payment({ id: 'a', method: 'cash', amountAed: 30_000 })
    const b = payment({ id: 'b', method: 'cash', amountAed: 30_000 })
    const c = payment({ id: 'c', method: 'virtual_asset', amountAed: 5 })
    expect(firedIds([a, b, c])).toEqual(firedIds([c, b, a]))
    expect(evaluateTriggers(deal(), [a, b, c], pack, context)).toEqual(evaluateTriggers(deal(), [a, b, c], pack, context))
  })
})

describe('evaluateTriggers: high-risk countries', () => {
  it('refuses a country list with no date or source, and says so', () => {
    for (const list of [
      { ...DEMO_COUNTRY_LIST, asOf: '' },
      { ...DEMO_COUNTRY_LIST, sourceName: ' ' },
      { ...DEMO_COUNTRY_LIST, sourceUrl: '' },
    ]) {
      const result = evaluateTriggers(deal(), [payment({ originCountry: 'XX' })], pack, { highRiskCountries: list })
      expect(result.fired).toEqual([])
      expect(result.gaps.map((gap) => gap.code)).toEqual(['high_risk_country_list_unsourced'])
    }
  })

  it('asks the officer to confirm when the only link is a party', () => {
    const result = evaluateTriggers(deal(), [payment()], pack, { ...context, parties: [{ id: 'buyer', nationalityCountry: 'xx' }] })
    expect(result.fired.map((trigger) => trigger.reportType)).toEqual(['HRC'])
    expect(result.fired[0]?.gaps.map((gap) => gap.code)).toContain('high_risk_country_party_link_only')
    const byPayment = evaluateTriggers(deal(), [payment({ originCountry: 'XX' })], pack, context)
    expect(byPayment.fired[0]?.gaps.map((gap) => gap.code)).not.toContain('high_risk_country_party_link_only')
  })
})

describe('the engine never decides', () => {
  const sourceDir = fileURLToPath(new URL('.', import.meta.url))
  const sources = readdirSync(sourceDir)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && name !== 'fixtures.ts')
    .map((name) => ({ name, text: readFileSync(`${sourceDir}${name}`, 'utf8') }))

  it('reads no clock, no randomness and no files or network', () => {
    expect(sources.length).toBeGreaterThan(8)
    for (const { name, text } of sources) {
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
      for (const banned of ['Date.now', 'new Date()', 'Math.random', 'process.', 'fetch(', "from 'node:", 'require(', 'localeCompare', 'toLocale', 'Intl.']) {
        expect(code.includes(banned), `${name} uses ${banned}`).toBe(false)
      }
    }
  })

  it('has no field or value in any result that says approved', () => {
    const subject: ProceedSubject = { rating: 'low', enhancedChecksRecorded: 0, cdd: [cddCompleteness(cleanIndividual(), pack)], payments: [payment()] }
    const outputs = [
      canProceed(subject, pack),
      requiredReports({ ...deal(), payments: [payment()] }, [], pack, context),
      assessRisk({ subjectType: 'party', subjectId: 'buyer', parties: [cleanIndividual()] }, pack),
      cddCompleteness(cleanIndividual(), pack),
    ]
    for (const output of outputs) expect(JSON.stringify(output)).not.toMatch(/approv|cleared|"decision"|"filed"/i)
  })

  it('offers proceed only as a choice for the officer, and never with no customer checks given', () => {
    const none = canProceed({ rating: 'low', enhancedChecksRecorded: 0, cdd: [], payments: [] }, pack)
    expect(none.blockers.map((blocker) => blocker.kind)).toEqual(['cdd_incomplete'])
    expect(none.officerMayChoose).toEqual(['decline', 'exit_relationship'])
  })
})

describe('requiredReports: only a named officer raises a report', () => {
  const file = { ...deal(), payments: [payment()] }

  it('never returns an STR or SAR without a decision, however bad the deal looks', () => {
    const ugly = {
      ...deal(),
      payments: [
        payment({ method: 'cash', amountAed: 900_000, thirdPartyPayer: true, originCountry: 'XX' }),
        payment({ method: 'virtual_asset', amountAed: 500_000, anonymityEnhanced: true }),
      ],
    }
    const types = requiredReports(ugly, [], pack, context).reports.map((report) => report.reportType)
    expect(types).not.toContain('STR')
    expect(types).not.toContain('SAR')
    expect(types).not.toContain('CNMR')
    expect(types).not.toContain('PNMR')
  })

  it('raises nothing from a suspicion decision with no officer named', () => {
    const decisions: OfficerDecision[] = [
      { kind: 'suspicion', id: 's1', reportType: 'STR', officerUserId: '', decidedOn: '2026-12-04' },
      { kind: 'suspicion', id: 's2', reportType: 'SAR', officerUserId: '  ', decidedOn: '2026-12-04' },
    ]
    const result = requiredReports(file, decisions, pack, context)
    expect(result.reports).toEqual([])
    expect(result.gaps.map((gap) => gap.code)).toEqual(['decision_without_officer', 'decision_without_officer'])
  })

  it('raises no sanctions report or action from a match decision with no officer named', () => {
    const decisions: OfficerDecision[] = [
      { kind: 'sanctions_match', id: 'm1', partyId: 'buyer', decision: 'confirmed', decidedOn: '2026-12-04' },
      { kind: 'sanctions_match', id: 'm2', partyId: 'buyer', decision: 'partial', decidedOn: '2026-12-04' },
    ]
    const result = requiredReports(file, decisions, pack, context)
    expect(result.reports).toEqual([])
    expect(result.sanctionsActions).toEqual([])
    expect(result.gaps).toHaveLength(2)
  })

  it('gives one report for a decision passed in twice', () => {
    const decision: OfficerDecision = { kind: 'suspicion', id: 's1', reportType: 'STR', officerUserId: 'officer-1', decidedOn: '2026-12-04' }
    expect(requiredReports(file, [decision, { ...decision }], pack, context).reports).toHaveLength(1)
  })

  it('marks the whole result officer only', () => {
    expect(requiredReports(file, [], pack, context).officerOnly).toBe(true)
  })

  it('presents the five business days as confirmed only because a source read now states them', () => {
    const result = requiredReports(
      file,
      [{ kind: 'sanctions_match', id: 'm2', partyId: 'buyer', decision: 'partial', officerUserId: 'officer-1', decidedOn: '2026-12-04' }],
      pack,
      context,
    )
    const report = result.reports[0]!
    expect(report.reportType).toBe('PNMR')
    expect(report.deadlineConfirmed).toBe(true)
    expect(report.triggers[0]?.source).toMatchObject({ kind: 'guidance', requirementId: 'TF-048' })
    const trigger = pack.triggers.find((candidate) => candidate.id === 'tfs.partial_match_report')
    expect(trigger?.deadlineSource).toMatchObject({ kind: 'guidance', requirementId: 'SR-072' })
    expect(trigger?.deadlineSource?.kind === 'guidance' ? trigger.deadlineSource.quote : '').toContain('within 5 business days')
    expect(report.triggers[0]?.explanation).not.toContain('Not confirmed by any source read')
    expect(report.gaps.map((gap) => gap.openQuestion)).toEqual([6, 27])
  })

  it('counts no date due when the date of a partial match decision is missing, and says so', () => {
    const result = requiredReports(file, [{ kind: 'sanctions_match', id: 'm2', partyId: 'buyer', decision: 'partial', officerUserId: 'officer-1' }], pack, context)
    expect(result.reports[0]?.dueOn).toBeNull()
    expect(result.reports[0]?.triggers[0]?.explanation).toContain('no date due could be counted')
  })
})

describe('tipping off: what leaves the officer view', () => {
  const reported = assessRisk(
    {
      subjectType: 'party',
      subjectId: 'buyer',
      parties: [cleanIndividual()],
      payments: [payment({ method: 'cash' })],
      suspicionReported: { evidenceRefs: ['event:demo-1'] },
      sanctionsDecisions: [{ kind: 'sanctions_match', id: 'm', partyId: 'buyer', decision: 'undecided' }],
    },
    pack,
  )

  it('gives a public view with no trace of the report in reasons, floors, score or rating', () => {
    expect(reported.rating).toBe('high')
    const view = assessmentVisibleToAll(reported)
    expect(view.reasons.map((reason) => reason.factorId)).toEqual(['re.cash_payment'])
    expect(view.floors).toEqual([])
    expect(view.score).toBe(view.reasons.reduce((sum, reason) => sum + reason.weight, 0))
    expect(view.rating).toBe('low')
    expect(view.ratingFromScore).toBe('low')
    const text = JSON.stringify(view)
    for (const word of ['suspicion', 'FIU', 'reported', 'sanction', 'match_decision', 'officer_only', 'event:demo-1']) {
      expect(text.toLowerCase().includes(word.toLowerCase()), word).toBe(false)
    }
  })

  it('gives the same public view as a subject with no report at all', () => {
    const clean = assessRisk({ subjectType: 'party', subjectId: 'buyer', parties: [cleanIndividual()], payments: [payment({ id: 'x', method: 'cash' })] }, pack)
    const view = assessmentVisibleToAll(reported)
    expect([view.score, view.rating, view.floors.length, view.reasons.length]).toEqual([clean.score, clean.rating, clean.floors.length, clean.reasons.length])
  })

  it('tags every floor with the visibility of its factor', () => {
    expect(reported.floors.map((floor) => [floor.factorId, floor.visibility])).toEqual([['re.suspicion_reported', 'officer_only']])
  })

  it('has no risk reason, visible to all, that speaks of a report, the FIU or a sanctions match', () => {
    for (const factor of pack.riskFactors.filter((candidate) => candidate.visibility === 'all')) {
      expect(`${factor.reason} ${factor.minimumRating?.text ?? ''}`).not.toMatch(/report|FIU|sanction|suspici/i)
    }
  })

  it('strips blockers that show a sanctions match or a report to the FIU', () => {
    const options = canProceed(
      {
        rating: 'high',
        enhancedChecksRecorded: 0,
        cdd: [cddCompleteness({ rootId: 'b', parties: [person('b', { identityVerified: false })], links: [] }, pack)],
        payments: [payment({ method: 'virtual_asset', anonymityEnhanced: true })],
        sanctionsDecisions: [
          { kind: 'sanctions_match', id: 'm1', partyId: 'b', decision: 'confirmed' },
          { kind: 'sanctions_match', id: 'm2', partyId: 'b', decision: 'undecided' },
        ],
        holds: [{ reportType: 'HRC', reportedOn: '2026-12-07' }],
        reportsNotYetMade: ['HRCA'],
        asOf: '2026-12-08',
      },
      pack,
    )
    expect(options.blockers).toHaveLength(7)
    const shown = blockersVisibleToAll(options, 'low')
    expect(shown.map((blocker) => blocker.kind)).toEqual(['cdd_incomplete', 'anonymity_enhanced_payment'])
    expect(JSON.stringify(shown)).not.toMatch(/report|FIU|sanction|match/i)
    expect(blockersVisibleToAll(options, 'high').map((blocker) => blocker.kind)).toContain('high_rating_needs_enhanced_checks')
  })

  it('marks every proceed rule that names a match or a report as officer only', () => {
    for (const rule of pack.proceedRules) {
      if (/report|FIU|sanction|match/i.test(rule.text)) expect(rule.visibility, rule.id).toBe('officer_only')
    }
  })
})

describe('canProceed: sanctions matches and country reports', () => {
  const base: ProceedSubject = { rating: 'low', enhancedChecksRecorded: 0, cdd: [cddCompleteness(cleanIndividual(), pack)], payments: [payment()] }

  it('blocks while a possible sanctions match waits for a decision', () => {
    const result = canProceed({ ...base, sanctionsDecisions: [{ kind: 'sanctions_match', id: 'm', partyId: 'buyer', decision: 'undecided' }] }, pack)
    expect(result.blockers.map((blocker) => [blocker.kind, blocker.absolute])).toEqual([['sanctions_match_unresolved', false]])
    expect(result.blockers[0]?.source).toMatchObject({ kind: 'guidance', requirementId: 'TF-017' })
    expect(result.officerMayChoose).not.toContain('proceed')
  })

  it('blocks while a high-risk country report is due but not yet made', () => {
    const result = canProceed({ ...base, reportsNotYetMade: ['HRC', 'HRC'] }, pack)
    expect(result.blockers.map((blocker) => blocker.kind)).toEqual(['high_risk_country_hold'])
    expect(result.blockers[0]?.text).toContain('has not been made yet')
    expect(result.officerMayChoose).not.toContain('proceed')
  })

  it('holds for three working days across a weekend and lifts on the third', () => {
    // Thursday 3 December 2026. Working days after it: Fri 4, Mon 7, Tue 8.
    const held = (asOf: string): boolean =>
      canProceed({ ...base, holds: [{ reportType: 'HRC', reportedOn: '2026-12-03' }], asOf }, pack).blockers.length > 0
    expect(held('2026-12-03')).toBe(true)
    expect(held('2026-12-07')).toBe(true)
    expect(held('2026-12-08')).toBe(false)
  })

  it('holds longer when holidays are supplied, and warns when none are', () => {
    const subject = { ...base, holds: [{ reportType: 'HRC' as const, reportedOn: '2026-12-03' }], asOf: '2026-12-08' }
    const withHoliday = canProceed({ ...subject, calendar: { holidays: ['2026-12-07'] } }, pack)
    expect(withHoliday.blockers[0]?.text).toContain('2026-12-09')
    expect(withHoliday.blockers[0]?.text).not.toContain('No public holidays were given')
    const none = canProceed({ ...subject, asOf: '2026-12-04' }, pack)
    expect(none.blockers[0]?.text).toContain('No public holidays were given')
  })

  it('keeps blocking after the period when the FIU objected', () => {
    const result = canProceed({ ...base, holds: [{ reportType: 'HRC', reportedOn: '2026-01-05', fiuObjected: true }], asOf: '2026-12-08' }, pack)
    expect(result.blockers[0]?.text).toContain('The FIU has objected')
  })
})

describe('traceOwnership: layers, aggregation, loops and bad records', () => {
  const graph = (parties: PartyGraph['parties'], links: PartyGraph['links']): PartyGraph => ({ rootId: 'c', parties, links })

  it('multiplies through layers: 50% of 50% is 25%, which meets the threshold', () => {
    const trace = traceOwnership(
      graph([company('c'), company('h'), person('p'), person('q'), person('r')], [owns('h', 'c', 50), owns('p', 'h', 50), owns('q', 'h', 50), owns('r', 'c', 50)]),
      25,
    )
    expect(trace.beneficialOwners.map((owner) => [owner.partyId, owner.effectivePercent])).toEqual([['r', 50], ['p', 25], ['q', 25]])
    expect(trace.layers).toBe(2)
  })

  it('leaves 49% of 50% (24.5%) below the threshold', () => {
    const trace = traceOwnership(graph([company('c'), company('h'), person('p'), person('r')], [owns('h', 'c', 50), owns('p', 'h', 49), owns('r', 'c', 50)]), 25)
    expect(trace.beneficialOwners.map((owner) => owner.partyId)).toEqual(['r'])
    expect(trace.belowThreshold.map((owner) => [owner.partyId, owner.effectivePercent])).toEqual([['p', 24.5]])
  })

  it('multiplies through three layers', () => {
    const trace = traceOwnership(
      graph([company('c'), company('h1'), company('h2'), person('p')], [owns('h1', 'c', 80), owns('h2', 'h1', 70), owns('p', 'h2', 60)]),
      25,
    )
    expect(trace.beneficialOwners[0]?.effectivePercent).toBeCloseTo(33.6, 9)
    expect(trace.layers).toBe(3)
  })

  it('adds up one person reaching the customer by two chains', () => {
    const trace = traceOwnership(
      graph([company('c'), company('h1'), company('h2'), person('p')], [owns('h1', 'c', 50), owns('h2', 'c', 50), owns('p', 'h1', 20), owns('p', 'h2', 30)]),
      25,
    )
    expect(trace.beneficialOwners.map((owner) => [owner.partyId, owner.effectivePercent, owner.paths.length])).toEqual([['p', 25, 2]])
  })

  it('points out people who are each below the threshold but reach it together, and adds nobody as an owner', () => {
    const trace = traceOwnership(
      graph([company('c'), person('a'), person('b'), person('d'), person('big')], [owns('a', 'c', 10), owns('b', 'c', 10), owns('d', 'c', 10), owns('big', 'c', 70)]),
      25,
    )
    expect(trace.beneficialOwners.map((owner) => owner.partyId)).toEqual(['big'])
    expect(trace.aggregateBelowThreshold).toEqual({ partyIds: ['a', 'b', 'd'], totalPercent: 30 })
    const small = traceOwnership(graph([company('c'), person('a'), person('b'), person('big')], [owns('a', 'c', 10), owns('b', 'c', 10), owns('big', 'c', 80)]), 25)
    expect(small.aggregateBelowThreshold).toBeNull()
  })

  it('ends a loop and reports it, with no owner invented', () => {
    const trace = traceOwnership(graph([company('c'), company('h')], [owns('h', 'c', 100), owns('c', 'h', 100)]), 25)
    expect(trace.beneficialOwners).toEqual([])
    expect(trace.problems.map((problem) => problem.kind)).toEqual(['ownership_loop'])
  })

  it('still finds the person beside a loop, and copes with an entity that owns itself', () => {
    const trace = traceOwnership(
      graph([company('c'), company('h'), person('p')], [owns('h', 'c', 60), owns('c', 'h', 50), owns('p', 'h', 50), owns('c', 'c', 40)]),
      25,
    )
    expect(trace.beneficialOwners.map((owner) => [owner.partyId, owner.effectivePercent])).toEqual([['p', 30]])
    expect(trace.problems.filter((problem) => problem.kind === 'ownership_loop').length).toBeGreaterThan(0)
  })

  it('reports a shareholder whose percentage is missing, even beside owners with one', () => {
    const links: PartyGraph['links'] = [
      owns('p', 'c', 60),
      { id: 'no-percent', entityId: 'c', holderId: 'q', role: 'shareholder' },
    ]
    const trace = traceOwnership(graph([company('c'), person('p'), person('q')], links), 25)
    expect(trace.problems).toContainEqual({ kind: 'percent_missing', entityId: 'c', holderId: 'q' })
    const items = cddCompleteness(graph([company('c', { sourceOfFunds: { verified: true } }), person('p'), person('q')], links), pack)
    expect(items.complete).toBe(false)
    expect(items.missing.map((item) => item.text).join(' ')).toContain('Record the percentage')
  })

  it('does not count a percentage that is negative, over 100 or not a number', () => {
    for (const bad of [-10, 140, Number.NaN, Number.POSITIVE_INFINITY]) {
      const trace = traceOwnership(graph([company('c'), person('p'), person('q')], [owns('p', 'c', bad), owns('q', 'c', 30)]), 25)
      expect(trace.problems).toContainEqual({ kind: 'percent_invalid', entityId: 'c', holderId: 'p' })
      expect(trace.beneficialOwners.map((owner) => owner.partyId)).toEqual(['q'])
    }
  })

  it('reports shares that add up to more than 100%', () => {
    const trace = traceOwnership(graph([company('c'), person('p'), person('q')], [owns('p', 'c', 80), owns('q', 'c', 80)]), 25)
    expect(trace.problems).toContainEqual({ kind: 'shares_over_100', entityId: 'c', recordedPercent: 160 })
  })

  it('reports a root that is not in the graph', () => {
    expect(traceOwnership({ rootId: 'ghost', parties: [], links: [] }, 25).problems).toEqual([{ kind: 'unknown_party', entityId: 'ghost', partyId: 'ghost' }])
  })

  it('orders owners the same way whatever order the records arrive in', () => {
    const parties = [company('c'), person('b'), person('a'), person('B')]
    const links = [owns('b', 'c', 30), owns('a', 'c', 30), owns('B', 'c', 30)]
    const forward = traceOwnership(graph(parties, links), 25).beneficialOwners.map((owner) => owner.partyId)
    const backward = traceOwnership(graph([...parties].reverse(), [...links].reverse()), 25).beneficialOwners.map((owner) => owner.partyId)
    expect(forward).toEqual(['B', 'a', 'b'])
    expect(backward).toEqual(forward)
  })
})

describe('cddCompleteness: source of wealth and politically exposed persons', () => {
  const texts = (pep: 'foreign' | 'domestic' | 'former', highRisk = false): string[] =>
    cddCompleteness({ rootId: 'b', parties: [person('b', { sourceOfFunds: { verified: true }, pep: { category: pep }, highRisk })], links: [] }, pack).missing.map((item) => item.checkId)

  it('asks for source of wealth from a foreign politically exposed person', () => {
    expect(texts('foreign')).toEqual(['source_of_wealth'])
  })

  it('does not make it automatic for a domestic or former one, as the Guidelines say', () => {
    expect(texts('domestic')).toEqual([])
    expect(texts('former')).toEqual([])
  })

  it('asks for it once a domestic or former one is rated high', () => {
    expect(texts('domestic', true)).toEqual(['source_of_wealth'])
    expect(texts('former', true)).toEqual(['source_of_wealth'])
  })
})

describe('retentionUntil: latest of, leap years, missing events', () => {
  it('takes the latest event whatever order the events arrive in', () => {
    const events = [
      { kind: 'final_judgment' as const, occurredOn: '2027-06-30' },
      { kind: 'relationship_ended' as const, occurredOn: '2026-01-15' },
      { kind: 'inspection_completed' as const, occurredOn: '2028-03-01' },
      { kind: 'entity_dissolved' as const, occurredOn: '2026-11-11' },
    ]
    expect(retentionUntil({ events }, pack).retainUntil).toBe('2033-03-01')
    expect(retentionUntil({ events: [...events].reverse() }, pack).retainUntil).toBe('2033-03-01')
    expect(retentionUntil({ events }, pack).basis?.kind).toBe('inspection_completed')
  })

  it('never ends early from 29 February: five years on is 1 March', () => {
    expect(retentionUntil({ events: [{ kind: 'relationship_ended', occurredOn: '2028-02-29' }] }, pack).retainUntil).toBe('2033-03-01')
    expect(addYears('2028-02-29', 4)).toBe('2032-02-29')
    expect(addYears('2027-02-28', 5)).toBe('2032-02-28')
  })

  it('keeps the record, with no date, while no event has happened', () => {
    const result = retentionUntil({ events: [] }, pack)
    expect(result.retainUntil).toBeNull()
    expect(result.basis).toBeNull()
    expect(retentionUntil({ events: [], extendedUntil: '2040-01-01' }, pack).retainUntil).toBeNull()
  })

  it('never lets an extension shorten the period, and honours a longer one', () => {
    const events = [{ kind: 'relationship_ended' as const, occurredOn: '2026-12-08' }]
    expect(retentionUntil({ events, extendedUntil: '2027-01-01' }, pack).retainUntil).toBe('2031-12-08')
    const longer = retentionUntil({ events, extendedUntil: '2040-01-01' }, pack)
    expect(longer.retainUntil).toBe('2040-01-01')
    expect(longer.source).toMatchObject({ requirementId: 'DG-344' })
  })

  it('refuses an event date that is not a real date', () => {
    expect(() => retentionUntil({ events: [{ kind: 'relationship_ended', occurredOn: '2026-02-30' }] }, pack)).toThrow(RangeError)
  })
})

describe('business days', () => {
  it('skips the weekend: one day after a Friday is the Monday', () => {
    expect(addBusinessDays('2026-12-04', 1)).toBe('2026-12-07')
    expect(addBusinessDays('2026-12-05', 1)).toBe('2026-12-07')
    expect(addBusinessDays('2026-12-04', 5)).toBe('2026-12-11')
  })

  it('skips holidays that are supplied, including one next to a weekend', () => {
    expect(addBusinessDays('2026-12-04', 1, { holidays: ['2026-12-07'] })).toBe('2026-12-08')
    expect(addBusinessDays('2026-12-03', 3, { holidays: ['2026-12-04', '2026-12-07', '2026-12-08'] })).toBe('2026-12-11')
  })

  it('returns the start for zero and refuses negative or fractional counts', () => {
    expect(addBusinessDays('2026-12-05', 0)).toBe('2026-12-05')
    expect(() => addBusinessDays('2026-12-04', -1)).toThrow(RangeError)
    expect(() => addBusinessDays('2026-12-04', 1.5)).toThrow(RangeError)
    expect(() => addBusinessDays('2026-12-04', Number.NaN)).toThrow(RangeError)
  })

  it('refuses a holiday that is not a real ISO date, so a typing slip cannot shorten a hold', () => {
    expect(() => addBusinessDays('2026-12-04', 1, { holidays: ['2026-12-7'] })).toThrow(RangeError)
    expect(() => addBusinessDays('2026-12-04', 1, { holidays: ['07/12/2026'] })).toThrow(RangeError)
    expect(() => isBusinessDay('2026-12-04', { holidays: ['2026-02-30'] })).toThrow(RangeError)
    expect(() => businessDaysBetween('2026-12-04', '2026-12-08', { holidays: ['soon'] })).toThrow(RangeError)
  })

  it('refuses a weekend that covers the whole week or names a day that does not exist', () => {
    expect(() => addBusinessDays('2026-12-04', 1, { weekend: [0, 1, 2, 3, 4, 5, 6] })).toThrow(RangeError)
    expect(() => addBusinessDays('2026-12-04', 1, { weekend: [7 as 0] })).toThrow(RangeError)
  })

  it('uses another working week when given one', () => {
    // Friday and Saturday off: one day after Thursday 3 December 2026 is Sunday 6.
    expect(addBusinessDays('2026-12-03', 1, { weekend: [5, 6] })).toBe('2026-12-06')
  })

  it('counts nothing when the end is on or before the start', () => {
    expect(businessDaysBetween('2026-12-08', '2026-12-08')).toBe(0)
    expect(businessDaysBetween('2026-12-08', '2026-12-01')).toBe(0)
    expect(businessDaysBetween('2026-12-04', '2026-12-08')).toBe(2)
  })
})

describe('cddCompleteness: owners who reach the threshold only together', () => {
  it('asks the officer to assess them, without calling the checks incomplete', () => {
    const graph: PartyGraph = {
      rootId: 'c',
      parties: [company('c', { sourceOfFunds: { verified: true } }), person('a'), person('b'), person('d'), person('big')],
      links: [owns('a', 'c', 10), owns('b', 'c', 10), owns('d', 'c', 10), owns('big', 'c', 70)],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.complete).toBe(true)
    expect(result.toAssess).toHaveLength(1)
    expect(result.toAssess[0]?.text).toContain('30% between them')
    expect(result.toAssess[0]?.source).toMatchObject({ requirementId: 'ER-055' })
    expect(cddCompleteness(cleanIndividual(), pack).toAssess).toEqual([])
  })
})

describe('assessRisk: country data and thresholds come from outside the engine', () => {
  const foreign = (): PartyGraph => ({ rootId: 'b', parties: [person('b', { nationalityCountry: 'XX' })], links: [] })

  it('does not use a country list with no date or source, and says so', () => {
    const result = assessRisk(
      { subjectType: 'party', subjectId: 'b', parties: [foreign()], highRiskCountries: { ...DEMO_COUNTRY_LIST, sourceUrl: '' } },
      pack,
    )
    expect(result.reasons.map((reason) => reason.factorId)).not.toContain('re.high_risk_jurisdiction')
    expect(result.gaps.map((gap) => gap.code)).toEqual(['high_risk_country_list_unsourced'])
  })

  it('uses a dated, sourced list and sets the high floor', () => {
    const result = assessRisk({ subjectType: 'party', subjectId: 'b', parties: [foreign()], highRiskCountries: DEMO_COUNTRY_LIST }, pack)
    expect(result.rating).toBe('high')
    expect(result.gaps).toEqual([])
  })

  it('holds no ownership threshold or country of its own in the engine source', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url))
    for (const name of ['risk.ts', 'ownership.ts', 'cdd.ts', 'triggers.ts', 'reports.ts', 'proceed.ts', 'retention.ts']) {
      const code = readFileSync(`${dir}${name}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
      expect(code, name).not.toMatch(/\b25\b|55[_,]?000|https?:\/\//)
    }
  })
})
