import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  AE_DPMS_BENEFICIAL_OWNER_THRESHOLD_PERCENT,
  AE_DPMS_DATA_DISCLOSURE_NOTICE,
  AE_DPMS_DEFAULT_WEIGHTS,
  AE_DPMS_RISK_METHODOLOGY_APPROVAL_SOURCE,
  AE_DPMS_RISK_METHODOLOGY_SECTOR_SOURCE,
  AE_DPMS_RULE_CONTEXT,
  AE_DPMS_SUPPLY_CHAIN,
  aeDpms,
  DPMSR_THRESHOLD_AED,
  listAeDpmsExtraSources,
} from './ae-dpms'
import type { AeDpmsRiskFactorId } from './ae-dpms'
import { GUIDANCE_DOCUMENTS } from './guidance-rows'
import { instrumentRank, listSourcedRules, PARTY_KINDS } from './types'
import type { PartyKind, RuleSource } from './types'
import { cddCompleteness } from '../engine/cdd'
import { cleanIndividual, company, DEMO_COUNTRY_LIST, deal, owns, payment, person } from '../engine/fixtures'
import { assertBuilt } from '../engine/guard'
import { blockersVisibleToAll, canProceed } from '../engine/proceed'
import { requiredReports } from '../engine/reports'
import type { DealFile } from '../engine/reports'
import { retentionUntil } from '../engine/retention'
import { assessmentVisibleToAll, assessRisk } from '../engine/risk'
import type { RiskSubject } from '../engine/risk'
import { evaluateTriggers } from '../engine/triggers'
import type { OfficerDecision, PartyGraph, PartyNode, PaymentInput } from '../engine/types'

interface RequirementRow {
  id: string
  source: string
  instrument: string
  section: string
  page: number
  quote: string
  requirement: string
}

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const rows = JSON.parse(readFileSync(`${root}docs/regulatory/requirements.json`, 'utf8')) as RequirementRow[]
const rowsById = new Map(rows.map((row) => [row.id, row]))
const openQuestions = readFileSync(`${root}docs/OPEN_QUESTIONS.md`, 'utf8')
const openQuestionNumbers = new Set([...openQuestions.matchAll(/^\| (\d+) \|/gm)].map((match) => Number(match[1])))

const pack = aeDpms
const W = AE_DPMS_DEFAULT_WEIGHTS
const id = (source: RuleSource | undefined): string => (source?.kind === 'guidance' ? source.requirementId : '')
const quoteOf = (requirementId: string): string => rowsById.get(requirementId)?.quote ?? ''
/** The quote and the restated requirement of a row. Circular rows quote only a few words. */
const rowText = (requirementId: string): string => `${quoteOf(requirementId)} ${rowsById.get(requirementId)?.requirement ?? ''}`

/** Every problem with one source. Empty when it matches requirements.json word for word. */
function problems(label: string, source: RuleSource | undefined): string[] {
  if (!source) return [`${label}: no source`]
  if (source.kind !== 'guidance') return [`${label}: not a row of requirements.json`]
  const original = rowsById.get(source.requirementId)
  if (!original) return [`${label}: ${source.requirementId} is not in requirements.json`]
  const document = Object.values(GUIDANCE_DOCUMENTS).find((candidate) => candidate.id === original.source)
  const found: string[] = []
  if (source.quote !== original.quote || source.quote.trim() === '') found.push(`${label}: quote differs from ${source.requirementId}`)
  if (source.instrument !== original.instrument) found.push(`${label}: instrument differs from ${source.requirementId}`)
  if (source.section !== original.section || source.page !== original.page) found.push(`${label}: place differs from ${source.requirementId}`)
  if (!document || source.url !== document.url || source.document !== document.title) found.push(`${label}: wrong document`)
  return found
}

const extraSources = listAeDpmsExtraSources()

describe('ae.dpms pack: header', () => {
  it('is built, coloured saffron and supervised by the Ministry', () => {
    expect(pack.id).toBe('ae.dpms')
    expect(pack.status).toBe('built')
    expect(() => assertBuilt(pack)).not.toThrow()
    expect(pack.jurisdiction).toBe('AE')
    expect(pack.colourToken).toBe('saffron')
    expect(pack.supervisor?.shortName).toBe('MoET')
    expect(pack.supervisor?.scope).toContain('Mainland and commercial free zones only')
    expect(pack.supervisor?.source).toMatchObject({ requirementId: 'DG-001' })
    expect(quoteOf('DG-001')).toContain('dealers in precious metals and stones')
    expect(pack.effectiveDate).toBe('2026-12-09')
  })

  it('has every part a built pack needs, each with a source', () => {
    expect(pack.scope.length).toBeGreaterThan(0)
    expect(pack.complianceOfficer).not.toBeNull()
    for (const kind of PARTY_KINDS) expect(pack.requiredChecks[kind].length).toBeGreaterThan(0)
    expect(pack.triggers.length).toBeGreaterThan(0)
    expect(pack.riskFactors.length).toBeGreaterThan(0)
    expect(pack.redFlags.length).toBeGreaterThan(0)
    expect(pack.retention).not.toBeNull()
    const rules = listSourcedRules(pack)
    const count = (type: string): number => rules.filter((rule) => rule.ruleType === type).length
    expect(count('scope')).toBe(pack.scope.length)
    expect(count('trigger')).toBe(pack.triggers.length)
    expect(count('risk_factor')).toBe(pack.riskFactors.length)
    expect(count('red_flag')).toBe(pack.redFlags.length)
    expect(count('required_check')).toBe(PARTY_KINDS.reduce((sum, kind) => sum + pack.requiredChecks[kind].length, 0))
    expect(count('retention')).toBe(1)
  })

  it('lists as a source every document a rule cites, and no other', () => {
    const cited = new Set<string>()
    for (const rule of listSourcedRules(pack)) cited.add(rowsById.get(id(rule.source))?.source ?? '')
    for (const extra of extraSources) cited.add(rowsById.get(id(extra.source))?.source ?? '')
    expect([...cited].sort()).toEqual(pack.sources.map((source) => source.id).sort())
  })

  it('cites the five documents of the sector', () => {
    const ids = pack.sources.map((source) => source.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        GUIDANCE_DOCUMENTS['dpms-supplemental'].id,
        GUIDANCE_DOCUMENTS['circular-08-2021'].id,
        GUIDANCE_DOCUMENTS['circular-02-2023'].id,
        GUIDANCE_DOCUMENTS['gold-sourcing'].id,
        GUIDANCE_DOCUMENTS['decree-68-2024'].id,
      ]),
    )
  })
})

describe('ae.dpms pack: sources', () => {
  it('cites a row of requirements.json, word for word, for every rule', () => {
    const found = listSourcedRules(pack).flatMap((rule) => problems(`${rule.ruleType} ${rule.id}`, rule.source))
    expect(found).toEqual([])
  })

  it('cites a row, word for word, for every supply chain statement, the notice and the approval of the weights', () => {
    expect(extraSources.length).toBeGreaterThan(50)
    expect(extraSources.flatMap((extra) => problems(extra.id, extra.source))).toEqual([])
    const ids = extraSources.map((extra) => extra.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has no unconfirmed rule', () => {
    // Pinned: adding a rule with no row behind it must be deliberate.
    const unconfirmed = [
      ...listSourcedRules(pack).filter((rule) => rule.source.kind === 'unconfirmed').map((rule) => `${rule.ruleType} ${rule.id}`),
      ...extraSources.filter((extra) => extra.source.kind === 'unconfirmed').map((extra) => extra.id),
    ]
    expect(unconfirmed).toEqual([])
  })

  it('never puts a stronger instrument behind a weaker one', () => {
    const rules = listSourcedRules(pack)
    const primary = new Map(rules.filter((rule) => rule.supports === undefined).map((rule) => [rule.id, rule.source]))
    const outranked: string[] = []
    for (const rule of rules) {
      if (rule.supports === undefined) continue
      const main = primary.get(rule.supports)
      if (main?.kind !== 'guidance' || rule.source.kind !== 'guidance') continue
      if (instrumentRank(rule.source.instrument) < instrumentRank(main.instrument)) outranked.push(rule.id)
    }
    expect(outranked).toEqual([])
  })

  it('cites the strongest instrument that states each rule', () => {
    const byId = new Map(listSourcedRules(pack).map((rule) => [rule.id, rule.source]))
    const expected: [string, string, string][] = [
      ['scope.dealers_precious_metals_stones', 'executive_regulations', 'ER-016'],
      ['ae.dpms.compliance_officer', 'executive_regulations', 'ER-087'],
      ['individual:identity', 'law', 'FL-051'],
      ['company:representatives', 'executive_regulations', 'ER-051'],
      ['company:screening', 'cabinet_resolution', 'TF-015'],
      ['company:beneficial_owners', 'executive_regulations', 'ER-055'],
      ['company:senior_managing_official', 'executive_regulations', 'ER-057'],
      ['legal_arrangement:arrangement_parties', 'executive_regulations', 'ER-058'],
      ['individual:source_of_wealth', 'executive_regulations', 'ER-067'],
      ['DPMSR', 'circular', 'DP-192'],
      ['dpmsr.individual_cash', 'circular', 'DP-192'],
      ['dpmsr.entity_cash_or_wire', 'circular', 'DP-196'],
      ['STR', 'law', 'FL-044'],
      ['suspicion.str', 'law', 'FL-044'],
      ['tfs.confirmed_match_report', 'cabinet_resolution', 'TF-021'],
      ['tfs.partial_match_report', 'circular', 'TF-048'],
      ['tfs.freeze_without_delay', 'cabinet_resolution', 'TF-018'],
      ['proceed.cdd_incomplete', 'executive_regulations', 'ER-038'],
      ['ae.dpms.retention', 'executive_regulations', 'ER-100'],
    ]
    for (const [ruleId, instrument, requirementId] of expected) {
      expect(byId.get(ruleId), ruleId).toMatchObject({ kind: 'guidance', instrument, requirementId })
    }
  })

  it('words a rule as "must", "barred" or "may only" only where the cited row is that strong', () => {
    const worded: { id: string; text: string; source: RuleSource }[] = []
    for (const kind of PARTY_KINDS) for (const check of pack.requiredChecks[kind]) worded.push({ id: check.id, text: check.text, source: check.source })
    for (const trigger of pack.triggers) worded.push({ id: trigger.id, text: trigger.text, source: trigger.source })
    for (const rule of pack.sanctionsRules) worded.push({ id: rule.id, text: rule.text, source: rule.source })
    for (const rule of pack.proceedRules) worded.push({ id: rule.id, text: rule.text, source: rule.source })
    for (const report of pack.reportTypes) {
      worded.push({ id: report.code, text: report.description, source: report.source })
      if (report.holdAfterReporting) worded.push({ id: `${report.code}.hold`, text: report.holdAfterReporting.text, source: report.holdAfterReporting.source })
    }
    for (const factor of pack.riskFactors) {
      worded.push({ id: factor.id, text: factor.reason, source: factor.source })
      if (factor.minimumRating) worded.push({ id: `${factor.id}.floor`, text: factor.minimumRating.text, source: factor.minimumRating.source })
    }
    const chain = AE_DPMS_SUPPLY_CHAIN
    for (const item of [
      ...chain.appliesTo,
      ...chain.supplierChecks,
      chain.enhancedDueDiligence.when,
      ...chain.enhancedDueDiligence.conduct,
      ...chain.enhancedDueDiligence.items,
      ...chain.riskResponses,
      ...chain.audit,
      ...chain.reporting,
      ...chain.records,
    ]) {
      worded.push({ id: `supply_chain.${item.id}`, text: item.text, source: item.source })
    }
    const weak: string[] = []
    for (const item of worded) {
      if (!/\bmust\b|\bbarred\b|\bmay only\b/i.test(item.text)) continue
      const original = rowsById.get(id(item.source))
      const strong = /\bmust\b|\bshall\b|required|obliged|obligated|may only|mandatory|not permitted|prohibited|punished/i.test(
        `${original?.requirement ?? ''} ${original?.quote ?? ''}`,
      )
      if (!strong) weak.push(`${item.id} cites ${id(item.source)}`)
    }
    expect(weak).toEqual([])
  })

  it('ships no web address and no em dash in its own copy', () => {
    const text = readFileSync(fileURLToPath(new URL('./ae-dpms.ts', import.meta.url)), 'utf8')
    expect(text).not.toMatch(/https?:\/\//)
    expect(text).not.toContain(String.fromCharCode(0x2014))
    const copy = JSON.stringify({ pack, AE_DPMS_SUPPLY_CHAIN, AE_DPMS_DATA_DISCLOSURE_NOTICE }, (key, value: unknown) =>
      key === 'quote' ? undefined : value,
    )
    expect(copy).not.toContain(String.fromCharCode(0x2014))
  })
})

describe('ae.dpms pack: scope and amounts', () => {
  it('takes AED 55,000 from the rows that print it, and holds no other amount', () => {
    expect(DPMSR_THRESHOLD_AED).toBe(55_000)
    for (const requirementId of ['ER-016', 'DP-192', 'DP-194', 'DP-196']) {
      expect(rowText(requirementId), requirementId).toMatch(/55,000/)
    }
    const dealers = pack.scope[0]!
    expect(dealers).toMatchObject({ thresholdAed: 55_000, thresholdBasis: 'single_or_linked_cash_transactions' })
    expect(dealers.source).toMatchObject({ requirementId: 'ER-016' })
    expect(pack.scope).toHaveLength(1)

    const copy = JSON.stringify({ pack: { ...pack, sources: [] }, AE_DPMS_SUPPLY_CHAIN }, (key, value: unknown) => (key === 'quote' ? undefined : value))
    const amounts = new Set([...copy.matchAll(/AED\s*([\d,]+)/g)].map((match) => match[1]))
    expect([...amounts]).toEqual(['55,000'])
    for (const trigger of pack.triggers) {
      if (trigger.condition.kind === 'payment_total_at_least') expect(trigger.condition.thresholdAed).toBe(DPMSR_THRESHOLD_AED)
    }
  })

  it('brings a business into scope only by the rule of the Executive Regulations', () => {
    // The refiner duty of Ministerial Decree 68 is not a second way into
    // scope with no amount: the Regulations bind a refinery that falls under
    // the dealer definition (GS-011, GS-009). It is held with the supply chain.
    for (const rule of pack.scope) {
      expect(rule.source).toMatchObject({ instrument: 'executive_regulations' })
      expect(rule.thresholdAed).toBe(DPMSR_THRESHOLD_AED)
    }
    expect(pack.scope.map((rule) => rule.id)).toEqual(['scope.dealers_precious_metals_stones'])
    const refiners = AE_DPMS_SUPPLY_CHAIN.appliesTo.find((item) => item.id === 'refiners_and_recyclers')
    expect(id(refiners?.source)).toBe('GS-001')
    expect(refiners?.supportingSources?.map(id)).toEqual(expect.arrayContaining(['GS-011', 'GS-009']))
    expect(refiners?.text).toContain('open question 45')
    expect(refiners?.text).not.toMatch(/no amount applies/i)
    expect(rowText('GS-011')).toMatch(/definition of a DPMS|DPMS definition/)
    expect(pack.gaps.find((gap) => gap.openQuestion === 45)?.text).toContain('not a scope rule')
  })

  it('states a period in the supply chain rules only where the cited row prints the number', () => {
    const chain = AE_DPMS_SUPPLY_CHAIN
    const items = [...chain.riskResponses, ...chain.audit, ...chain.reporting, ...chain.records, ...chain.enhancedDueDiligence.conduct]
    let checked = 0
    for (const item of items) {
      for (const match of item.text.matchAll(/\b(\d+) (calendar days|days|months)\b/g)) {
        const cited = [item.source, ...(item.supportingSources ?? [])].map((source) => rowText(id(source))).join(' ')
        expect(cited, `${item.id}: ${match[0]}`).toMatch(new RegExp(`\\b${match[1]}\\b`))
        checked += 1
      }
    }
    expect(checked).toBeGreaterThan(3)
    expect(quoteOf('GS-041')).toMatch(/five|5/i)
    expect(quoteOf('GS-060')).toContain('bi-annual')
  })
})

describe('ae.dpms pack: required checks', () => {
  const kinds = (party: PartyKind): string[] => pack.requiredChecks[party].map((check) => check.spec.kind)

  it('asks for the same checks on a customer and on a supplier', () => {
    expect(kinds('individual')).toEqual(['identity_verification', 'representative_verification', 'sanctions_screening', 'source_of_funds', 'source_of_wealth'])
    expect(kinds('company')).toEqual(expect.arrayContaining(['beneficial_ownership', 'senior_managing_official', 'nominee_disclosure']))
    expect(kinds('legal_arrangement')).toEqual(expect.arrayContaining(['arrangement_parties', 'beneficial_ownership']))
    const identity = pack.requiredChecks.company.find((check) => check.spec.kind === 'identity_verification')
    expect(identity?.supportingSources?.map(id)).toEqual(expect.arrayContaining(['GS-017', 'DP-164']))
    const screening = pack.requiredChecks.company.find((check) => check.spec.kind === 'sanctions_screening')
    expect(screening?.supportingSources?.map(id)).toEqual(expect.arrayContaining(['GS-063', 'DP-115']))
  })

  it('takes the 25% from the Executive Regulations, and the source of funds on every party from the guidance', () => {
    expect(AE_DPMS_BENEFICIAL_OWNER_THRESHOLD_PERCENT).toBe(25)
    const ownership = pack.requiredChecks.company.find((check) => check.spec.kind === 'beneficial_ownership')
    expect(ownership?.spec).toMatchObject({ thresholdPercent: 25 })
    expect(quoteOf(id(ownership?.source))).toContain('25%')
    expect(quoteOf('GS-037')).toContain('25%')
    for (const kind of PARTY_KINDS) {
      const funds = pack.requiredChecks[kind].find((check) => check.spec.kind === 'source_of_funds')
      expect(funds?.appliesWhen).toBe('always')
      expect(funds?.source).toMatchObject({ instrument: 'guidance', requirementId: 'DP-093' })
      const wealth = pack.requiredChecks[kind].find((check) => check.spec.kind === 'source_of_wealth')
      expect(wealth?.appliesWhen).toBe('high_risk_or_pep')
    }
    expect(pack.gaps.find((gap) => gap.openQuestion === 44)?.affects).toEqual(['source_of_funds'])
    // DP-093 says "should", for ongoing relationships and high-risk one-off
    // transactions. Asking for it on every party is a product choice, and the
    // check and the gap say so.
    expect(rowText('DP-093')).toMatch(/\bshould\b/)
    const funds = pack.requiredChecks.individual.find((check) => check.spec.kind === 'source_of_funds')
    expect(funds?.text).toContain('should be done for ongoing relationships and for high-risk one-off transactions')
    expect(funds?.text).toContain('identlayer asks for it on every party')
    expect(pack.gaps.find((gap) => gap.openQuestion === 44)?.text).toContain('No source read asks for it on every party')
  })
})

// ---------------------------------------------------------------------------
// Engine runs
// ---------------------------------------------------------------------------

/** A sale of goods. The engine's deal is shaped for property, so the tenure is 'other'. */
const sale = () => deal({ tenure: 'other', priceAed: 80_000 })
const cash = (amountAed: number, overrides: Partial<PaymentInput> = {}): PaymentInput => payment({ method: 'cash', amountAed, ...overrides })
const wire = (amountAed: number): PaymentInput => payment({ method: 'bank_transfer', amountAed })
const file = (payments = [wire(10_000)]): DealFile => ({ ...sale(), payments })
const context = { highRiskCountries: DEMO_COUNTRY_LIST }
const individual = { ...context, parties: [{ id: 'customer', kind: 'individual' as const, residenceCountry: 'AE' }] }
const entity = { ...context, parties: [{ id: 'customer', kind: 'company' as const, incorporationCountry: 'AE' }] }
const arrangement = { ...context, parties: [{ id: 'customer', kind: 'legal_arrangement' as const }] }
const suspicion = (reportType: 'STR' | 'SAR'): OfficerDecision => ({
  kind: 'suspicion',
  id: `suspicion-${reportType}`,
  reportType,
  officerUserId: 'officer-1',
  decidedOn: '2026-12-07',
})
const match = (decision: 'confirmed' | 'partial'): OfficerDecision => ({
  kind: 'sanctions_match',
  id: `match-${decision}`,
  partyId: 'customer',
  decision,
  officerUserId: 'officer-1',
  decidedOn: '2026-12-07',
  measureAppliedOn: '2026-12-07',
})
const firedIds = (payments: PaymentInput[], ctx: Parameters<typeof evaluateTriggers>[3]): string[] =>
  evaluateTriggers(sale(), payments, pack, ctx).fired.map((item) => item.triggerId)

describe('ae.dpms pack: the dealer report (DPMSR)', () => {
  it('is named and filed as the circular says, with the documents the circular lists', () => {
    const report = pack.reportTypes.find((item) => item.code === 'DPMSR')
    expect(report).toMatchObject({ name: 'Dealers in Precious Metals and Stones Report', raisedBy: 'engine_trigger', fields: null, holdAfterReporting: null })
    expect(rowText('DP-192')).toContain('DPMSR')
    expect(report?.platform).toMatchObject({ name: 'goAML' })
    expect(id(report?.platform?.source)).toBe('DP-192')
    expect(report?.requiredDocuments?.map((document) => `${document.id} ${document.appliesTo} ${id(document.source)}`)).toEqual([
      'individual.resident_id individual DP-193',
      'individual.non_resident_id individual DP-195',
      'company.trade_licence company DP-197',
      'company.representative_id company DP-197',
      'transaction.records transaction DP-037',
    ])
    expect(pack.reportTypes.map((item) => item.code)).toEqual(['DPMSR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR', 'AIF', 'AIFT', 'RFI', 'RFIT'])
    for (const item of pack.reportTypes) expect(item.fields).toBeNull()
  })

  it('has two triggers at AED 55,000, worded as the circular words them', () => {
    const [forIndividuals, forEntities] = pack.triggers
    expect(forIndividuals).toMatchObject({
      id: 'dpmsr.individual_cash',
      reportType: 'DPMSR',
      raisedBy: 'engine',
      deadline: null,
      condition: { kind: 'payment_total_at_least', thresholdAed: 55_000, methods: ['cash'], counterpartyKinds: ['individual'] },
    })
    expect(forEntities).toMatchObject({
      id: 'dpmsr.entity_cash_or_wire',
      reportType: 'DPMSR',
      raisedBy: 'engine',
      deadline: null,
      condition: { kind: 'payment_total_at_least', thresholdAed: 55_000, methods: ['cash', 'bank_transfer'], counterpartyKinds: ['company', 'legal_arrangement'] },
    })
    expect(rowText('DP-192')).toMatch(/resident individuals.*cash/i)
    expect(rowText('DP-194')).toMatch(/non-resident individuals.*cash/i)
    expect(quoteOf('DP-196')).toContain('in cash or through wire')
    expect(forIndividuals?.supportingSources?.map(id)).toContain('DP-194')
  })

  it('fires for an individual who pays AED 55,000 or more in cash, and not below', () => {
    expect(firedIds([cash(55_000)], individual)).toEqual(['dpmsr.individual_cash'])
    expect(firedIds([cash(54_999.99)], individual)).toEqual([])
    expect(firedIds([cash(250_000)], individual)).toEqual(['dpmsr.individual_cash'])
  })

  it('adds up the cash instalments of one deal, and ignores other deals', () => {
    const result = evaluateTriggers(sale(), [cash(30_000, { id: 'a' }), cash(25_000, { id: 'b' }), cash(90_000, { id: 'c', dealId: 'deal-2' })], pack, individual)
    expect(result.fired.map((item) => item.triggerId)).toEqual(['dpmsr.individual_cash'])
    expect(result.fired[0]?.paymentIds).toEqual(['a', 'b'])
    expect(result.fired[0]?.explanation).toContain('AED 55,000')
    expect(result.fired[0]?.explanation).toContain('no time window')
    expect(firedIds([cash(30_000), cash(24_000)], individual)).toEqual([])
  })

  it('does not fire for an individual who pays by bank transfer', () => {
    expect(firedIds([wire(500_000)], individual)).toEqual([])
    expect(firedIds([cash(20_000), wire(500_000)], individual)).toEqual([])
  })

  it('fires for a company or a legal arrangement paying in cash or by wire transfer', () => {
    expect(firedIds([wire(55_000)], entity)).toEqual(['dpmsr.entity_cash_or_wire'])
    expect(firedIds([cash(55_000)], entity)).toEqual(['dpmsr.entity_cash_or_wire'])
    expect(firedIds([cash(30_000), wire(25_000)], entity)).toEqual(['dpmsr.entity_cash_or_wire'])
    expect(firedIds([wire(54_999)], entity)).toEqual([])
    expect(firedIds([wire(60_000)], arrangement)).toEqual(['dpmsr.entity_cash_or_wire'])
    expect(firedIds([payment({ method: 'cheque', amountAed: 900_000 })], entity)).toEqual([])
    expect(firedIds([payment({ method: 'virtual_asset', amountAed: 900_000 })], entity)).toEqual([])
  })

  it('still fires, with a gap, when the kind of counterparty is not recorded', () => {
    const result = evaluateTriggers(sale(), [cash(60_000)], pack, context)
    expect(result.fired.map((item) => item.triggerId)).toEqual(['dpmsr.individual_cash', 'dpmsr.entity_cash_or_wire'])
    for (const item of result.fired) expect(item.gaps.map((gap) => gap.code)).toContain('counterparty_kind_unknown')
    const reports = requiredReports(file([cash(60_000)]), [], pack, context)
    expect(reports.reports.map((report) => report.reportType)).toEqual(['DPMSR'])
  })

  it('does not take a refund off the total, and says so', () => {
    const result = evaluateTriggers(sale(), [cash(60_000), cash(-20_000, { id: 'refund-1' })], pack, individual)
    expect(result.fired.map((item) => item.triggerId)).toEqual(['dpmsr.individual_cash'])
    expect(result.fired[0]?.gaps.map((gap) => gap.code)).toContain('payment_refund_not_netted')
  })

  it('still applies a rule when one counterparty has a kind and another has none', () => {
    // A known individual and an unrecorded party, paid by wire: the unrecorded
    // party may be a company, so the entity rule must not be dropped.
    const mixed = { ...context, parties: [{ id: 'customer', kind: 'individual' as const }, { id: 'other' }] }
    const result = evaluateTriggers(sale(), [wire(60_000)], pack, mixed)
    expect(result.fired.map((item) => item.triggerId)).toEqual(['dpmsr.entity_cash_or_wire'])
    expect(result.fired[0]?.gaps.map((gap) => gap.code)).toContain('counterparty_kind_unknown')
    expect(result.fired[0]?.gaps.find((gap) => gap.code === 'counterparty_kind_unknown')?.text).toContain('One counterparty')
    // Every kind recorded and none matching: no report, no gap.
    expect(firedIds([wire(60_000)], individual)).toEqual([])
    // A matching kind needs no gap about kinds.
    const both = { ...context, parties: [{ id: 'customer', kind: 'company' as const }, { id: 'signatory', kind: 'individual' as const }] }
    const company = evaluateTriggers(sale(), [cash(60_000)], pack, both)
    expect(company.fired.map((item) => item.triggerId)).toEqual(['dpmsr.individual_cash', 'dpmsr.entity_cash_or_wire'])
    for (const item of company.fired) expect(item.gaps.map((gap) => gap.code)).not.toContain('counterparty_kind_unknown')
    expect(requiredReports(file([cash(60_000)]), [], pack, both).reports.map((report) => report.reportType)).toEqual(['DPMSR'])
  })

  it('tells the officer when a cheque or another method would bring the total to the threshold', () => {
    // A cashier's cheque is a cash equivalent (DP-176), but the circular does
    // not say whether it counts for the report (open question 41).
    const result = evaluateTriggers(sale(), [cash(30_000), payment({ id: 'cheque-1', method: 'cheque', amountAed: 30_000 })], pack, individual)
    expect(result.fired).toEqual([])
    const gap = result.gaps.find((item) => item.code === 'payment_method_not_counted')
    expect(gap).toMatchObject({ openQuestion: 41 })
    expect(gap?.text).toContain('cheque-1')
    expect(gap?.text).toContain('AED 60,000')
    // Below the threshold even with the cheque: nothing to say.
    expect(evaluateTriggers(sale(), [cash(20_000), payment({ method: 'cheque', amountAed: 20_000 })], pack, individual).gaps).toEqual([])
    // A bank transfer by an individual is plainly outside the circular: no gap.
    expect(evaluateTriggers(sale(), [wire(500_000)], pack, individual).gaps).toEqual([])
    // A company paying by cheque: the gap, and no report.
    const byCheque = evaluateTriggers(sale(), [payment({ method: 'cheque', amountAed: 900_000 })], pack, entity)
    expect(byCheque.fired).toEqual([])
    expect(byCheque.gaps.map((item) => item.code)).toEqual(['payment_method_not_counted'])
  })

  it('compares the total in fils, so a few fils below the threshold do not fire', () => {
    expect(firedIds([cash(27_499.99), cash(27_500)], individual)).toEqual([])
    expect(firedIds([cash(27_500), cash(27_500)], individual)).toEqual(['dpmsr.individual_cash'])
    expect(firedIds([cash(0), cash(Number.NaN, { id: 'bad' })], individual)).toEqual([])
    expect(evaluateTriggers(sale(), [cash(60_000, { id: 'x' }), cash(60_000, { id: 'x' })], pack, individual).fired[0]?.paymentIds).toEqual(['x'])
  })

  it('has no deadline, because no source read gives one', () => {
    const result = requiredReports(file([cash(60_000)]), [], pack, individual)
    expect(result.reports).toHaveLength(1)
    expect(result.reports[0]).toMatchObject({ reportType: 'DPMSR', dueOn: null, withoutDelay: false, deadlineConfirmed: false, officerOnly: true })
    const fired = result.reports[0]!.triggers[0]!
    expect(fired.deadline).toBeNull()
    expect(fired.gaps.map((gap) => gap.openQuestion)).toEqual(expect.arrayContaining([40, 41, 43]))
    expect(pack.gaps.find((gap) => gap.openQuestion === 40)?.text).toContain('Deadline not confirmed')
  })
})

describe('ae.dpms pack: triggers', () => {
  it('has the two dealer triggers and the five every DNFBP has', () => {
    expect(pack.triggers.map((trigger) => `${trigger.id} ${trigger.reportType} ${trigger.raisedBy}`)).toEqual([
      'dpmsr.individual_cash DPMSR engine',
      'dpmsr.entity_cash_or_wire DPMSR engine',
      'hrc.high_risk_country HRC engine',
      'suspicion.str STR officer_decision',
      'suspicion.sar SAR officer_decision',
      'tfs.confirmed_match_report CNMR officer_decision',
      'tfs.partial_match_report PNMR officer_decision',
    ])
  })

  it('fires every trigger, and nothing on a clean file', () => {
    const fired = new Set<string>()
    expect(requiredReports(file(), [], pack, individual).reports).toEqual([])

    for (const triggerId of firedIds([cash(60_000)], individual)) fired.add(triggerId)
    for (const triggerId of firedIds([wire(60_000)], entity)) fired.add(triggerId)

    const byPayment = evaluateTriggers(sale(), [wire(1_000), payment({ originCountry: 'XX', amountAed: 1_000 })], pack, individual)
    expect(byPayment.fired.map((item) => item.triggerId)).toEqual(['hrc.high_risk_country'])
    expect(byPayment.fired[0]?.deadline).toBeNull()
    const byParty = evaluateTriggers(sale(), [wire(1_000)], pack, { ...context, parties: [{ id: 'customer', kind: 'individual', nationalityCountry: 'ZZ' }] })
    expect(byParty.fired.map((item) => item.triggerId)).toEqual(['hrc.high_risk_country'])
    for (const item of [...byPayment.fired, ...byParty.fired]) fired.add(item.triggerId)

    const decisions = [suspicion('STR'), suspicion('SAR'), match('confirmed'), match('partial')]
    const result = requiredReports(file(), decisions, pack, individual)
    for (const report of result.reports) for (const trigger of report.triggers) fired.add(trigger.triggerId)
    expect(result.reports.map((report) => report.reportType).sort()).toEqual(['CNMR', 'PNMR', 'SAR', 'STR'])
    expect(result.officerOnly).toBe(true)

    expect([...fired].sort()).toEqual(pack.triggers.map((trigger) => trigger.id).sort())
  })

  it('never lets the engine raise a suspicion or sanctions report', () => {
    const worst = file([cash(5_000_000, { thirdPartyPayer: true }), payment({ method: 'virtual_asset', anonymityEnhanced: true })])
    const types = requiredReports(worst, [], pack, individual).reports.map((report) => report.reportType)
    expect(types).toEqual(['DPMSR'])
    for (const trigger of pack.triggers) {
      if (['STR', 'SAR', 'CNMR', 'PNMR'].includes(trigger.reportType)) expect(trigger.raisedBy).toBe('officer_decision')
    }
  })

  it('asks for both reports when a suspicious deal is also over the threshold', () => {
    const result = requiredReports(file([cash(70_000)]), [suspicion('STR')], pack, individual)
    expect(result.reports.map((report) => report.reportType).sort()).toEqual(['DPMSR', 'STR'])
    expect(quoteOf('DP-038')).toMatch(/both|STR/i)
  })

  it('holds the deadlines the sources state, and no other', () => {
    const result = requiredReports(file(), [suspicion('STR'), match('confirmed'), match('partial')], pack, individual)
    const report = (code: string) => result.reports.find((item) => item.reportType === code)
    expect(report('STR')).toMatchObject({ withoutDelay: true, dueOn: null })
    expect(report('CNMR')).toMatchObject({ withoutDelay: true, dueOn: null })
    // Five business days from Monday 7 December 2026.
    expect(report('PNMR')?.dueOn).toBe('2026-12-14')
    for (const trigger of pack.triggers) {
      if (trigger.deadline?.kind === 'business_days') {
        expect(quoteOf(id(trigger.deadlineSource)), trigger.id).toMatch(new RegExp(`\\b${trigger.deadline.days} business days`))
      }
      if (trigger.deadline?.kind === 'without_delay') expect(trigger.deadlineSource?.kind, trigger.id).toBe('guidance')
      for (const number of trigger.openQuestions) {
        expect(pack.gaps.some((gap) => gap.openQuestion === number), `${trigger.id} gap ${number}`).toBe(true)
      }
    }
    for (const code of ['HRC', 'HRCA']) {
      expect(pack.reportTypes.find((item) => item.code === code)?.holdAfterReporting?.workingDays).toBe(3)
    }
  })

  it('gives the sanctions steps in the order the sources give them', () => {
    const result = requiredReports(file(), [match('confirmed'), match('partial')], pack, individual)
    const steps = (decisionId: string): string[] =>
      result.sanctionsActions.filter((action) => action.decisionId === decisionId).map((action) => `${action.action} ${id(action.source)}`)
    expect(steps('match-confirmed')).toEqual([
      'freeze_without_delay TF-018',
      'do_not_proceed TF-012',
      'keep_in_place_until_instructed TF-045',
      'notify_by_email TF-046',
      'do_not_tell_anyone TF-027',
    ])
    expect(steps('match-partial')).toEqual([
      'suspend_without_delay TF-047',
      'keep_in_place_until_instructed TF-050',
      'notify_by_email TF-051',
      'do_not_tell_anyone TF-027',
    ])
  })
})

describe('ae.dpms pack: risk factors', () => {
  function subject(overrides: Partial<RiskSubject> = {}): RiskSubject {
    return {
      subjectType: 'party',
      subjectId: 'customer',
      parties: [cleanIndividual('customer')],
      payments: [wire(10_000)],
      highRiskCountries: DEMO_COUNTRY_LIST,
      ...overrides,
    }
  }
  const one = (overrides: Partial<PartyNode>): PartyGraph => ({ rootId: 'customer', parties: [person('customer', overrides)], links: [] })
  const observed = (code: NonNullable<RiskSubject['observations']>[number]['code'], ref: string): RiskSubject =>
    subject({ observations: [{ code, evidenceRefs: [ref] }] })
  const layered: PartyGraph = {
    rootId: 'top',
    parties: [company('top'), company('mid'), person('p')],
    links: [owns('mid', 'top', 100), owns('p', 'mid', 100)],
  }

  /** One minimal subject per factor: it must make that factor apply, and no other. */
  const CASES: Record<AeDpmsRiskFactorId, { input: RiskSubject; evidence: string }> = {
    'dpms.pep': { input: subject({ parties: [one({ pep: { category: 'foreign', evidenceRefs: ['event:pep'] } })] }), evidence: 'event:pep' },
    'dpms.pep_domestic_or_former': { input: subject({ parties: [one({ pep: { category: 'domestic' } })] }), evidence: 'party:customer' },
    'dpms.high_risk_jurisdiction': { input: subject({ parties: [one({ nationalityCountry: 'XX' })] }), evidence: 'party:customer' },
    'dpms.acts_for_third_party': { input: observed('acts_through_third_party', 'event:1'), evidence: 'event:1' },
    'dpms.profile_mismatch': { input: observed('financial_profile_mismatch', 'event:2'), evidence: 'event:2' },
    'dpms.complex_or_opaque_structure': { input: subject({ parties: [layered] }), evidence: 'party:top' },
    'dpms.non_resident': { input: subject({ parties: [one({ residenceCountry: 'QQ' })] }), evidence: 'party:customer' },
    'dpms.adverse_media': { input: observed('adverse_media', 'event:3'), evidence: 'event:3' },
    'dpms.cash_payment': { input: subject({ payments: [cash(5_000, { id: 'cash-1' })] }), evidence: 'payment:cash-1' },
    'dpms.cash_equivalent_payment': { input: observed('paid_with_cash_equivalent', 'event:4'), evidence: 'event:4' },
    'dpms.third_party_payer': { input: subject({ payments: [payment({ id: 'tp-1', thirdPartyPayer: true })] }), evidence: 'payment:tp-1' },
    'dpms.virtual_asset': { input: subject({ payments: [payment({ id: 'va-1', method: 'virtual_asset' })] }), evidence: 'payment:va-1' },
    'dpms.unusual_transaction': { input: observed('unusual_urgency_or_funding_pattern', 'event:5'), evidence: 'event:5' },
    'dpms.product_features': { input: observed('high_risk_product_features', 'event:6'), evidence: 'event:6' },
    'dpms.goods_from_high_risk_origin': { input: observed('goods_from_high_risk_origin', 'event:7'), evidence: 'event:7' },
    'dpms.origin_not_evidenced': { input: observed('origin_of_goods_not_evidenced', 'event:8'), evidence: 'event:8' },
    'dpms.payment_high_risk_country': { input: subject({ payments: [payment({ id: 'hr-1', originCountry: 'ZZ' })] }), evidence: 'payment:hr-1' },
    'dpms.non_face_to_face': { input: subject({ parties: [one({ onboardingChannel: 'non_face_to_face' })] }), evidence: 'party:customer' },
    'dpms.intermediary_unclear_role': { input: observed('introduced_by_intermediary', 'event:9'), evidence: 'event:9' },
    'dpms.partial_sanctions_match': {
      input: subject({ sanctionsDecisions: [{ kind: 'sanctions_match', id: 'm-1', partyId: 'customer', decision: 'undecided' }] }),
      evidence: 'match_decision:m-1',
    },
    'dpms.red_flags_recorded': {
      input: subject({ redFlags: [{ flagId: aeDpms.redFlags[0]!.id, evidenceRefs: ['event:10'] }] }),
      evidence: 'event:10',
    },
    'dpms.suspicion_reported': { input: subject({ suspicionReported: { evidenceRefs: ['event:11'] } }), evidence: 'event:11' },
    'dpms.supplier.counterparty_risk': { input: observed('supply_chain_counterparty_risk', 'event:12'), evidence: 'event:12' },
    'dpms.supplier.location_risk': { input: observed('supply_chain_location_risk', 'event:13'), evidence: 'event:13' },
    'dpms.supplier.transaction_risk': { input: observed('supply_chain_transaction_risk', 'event:14'), evidence: 'event:14' },
    'dpms.supplier.product_risk': { input: observed('supply_chain_product_risk', 'event:15'), evidence: 'event:15' },
    'dpms.supplier.delivery_channel_risk': { input: observed('supply_chain_delivery_risk', 'event:16'), evidence: 'event:16' },
  }

  it('scores a clean customer at zero', () => {
    const result = assessRisk(subject(), pack)
    expect(result).toMatchObject({ score: 0, rating: 'low', reasons: [], packId: 'ae.dpms', packVersion: pack.version })
  })

  for (const factorId of Object.keys(CASES) as AeDpmsRiskFactorId[]) {
    it(`fires ${factorId} alone, with its weight, evidence and source`, () => {
      const { input, evidence } = CASES[factorId]
      const result = assessRisk(input, pack)
      expect(result.reasons.map((reason) => reason.factorId)).toEqual([factorId])
      const reason = result.reasons[0]!
      expect(reason.weight).toBe(W[factorId])
      expect(reason.evidenceRefs).toContain(evidence)
      expect(reason.source.kind).toBe('guidance')
      expect(result.score).toBe(Math.min(100, W[factorId]))
    })
  }

  it('fires the third-party factor for a nominee in the ownership too', () => {
    const withNominee: PartyGraph = {
      rootId: 'co',
      parties: [company('co'), person('nom'), person('real')],
      links: [owns('nom', 'co', 100, { id: 'nominee-link', isNominee: true, nomineeForId: 'real' })],
    }
    const result = assessRisk(subject({ parties: [withNominee] }), pack)
    expect(result.reasons.map((reason) => reason.factorId)).toContain('dpms.acts_for_third_party')
  })

  it('has a case for every factor, and takes every weight from the named defaults', () => {
    expect(pack.riskFactors.map((factor) => factor.id).sort()).toEqual(Object.keys(W).sort())
    expect(Object.keys(CASES).sort()).toEqual(Object.keys(W).sort())
    for (const factor of pack.riskFactors) {
      expect(factor.weight).toBe(W[factor.id as AeDpmsRiskFactorId])
      expect(factor.weight).toBeGreaterThan(0)
    }
    // The weights are identlayer defaults: the rows cited are the ones on the
    // method, not on any number.
    expect(id(AE_DPMS_RISK_METHODOLOGY_APPROVAL_SOURCE)).toBe('DG-175')
    expect(quoteOf('DG-175')).toContain('formally approved by senior management')
    expect(id(AE_DPMS_RISK_METHODOLOGY_SECTOR_SOURCE)).toBe('DP-088')
    const text = readFileSync(fileURLToPath(new URL('./ae-dpms.ts', import.meta.url)), 'utf8')
    expect(text).toContain('These numbers are identlayer defaults.')
    expect(text).toContain('not as figures from the regulator')
    // No cited row prints a weight.
    for (const factor of pack.riskFactors) expect(quoteOf(id(factor.source)), factor.id).not.toMatch(/\bweight of \d|\b\d+ points\b/i)
  })

  it('sets a minimum rating only where a row requires it', () => {
    const floors = pack.riskFactors.filter((factor) => factor.minimumRating).map((factor) => `${factor.id} ${id(factor.minimumRating?.source)}`)
    expect(floors).toEqual([
      'dpms.pep DG-226',
      'dpms.high_risk_jurisdiction ER-094',
      'dpms.origin_not_evidenced DP-075',
      'dpms.payment_high_risk_country DG-236',
      'dpms.suspicion_reported DG-328',
    ])
    expect(quoteOf('DP-075')).toMatch(/high[- ]risk/i)
    // DP-075 sets the high rating for an unverifiable scrap claim, not for every doubt about origin.
    expect(quoteOf('DP-075')).toContain('scrap')
    expect(pack.riskFactors.find((factor) => factor.id === 'dpms.origin_not_evidenced')?.reason).toMatch(/scrap/)
    expect(assessRisk(CASES['dpms.pep'].input, pack).rating).toBe('high')
    expect(assessRisk(CASES['dpms.origin_not_evidenced'].input, pack).rating).toBe('high')
    expect(assessRisk(CASES['dpms.non_resident'].input, pack).rating).toBe('low')
    expect(assessRisk(CASES['dpms.supplier.location_risk'].input, pack).rating).not.toBe('low')
  })

  it('covers customer, transaction, geographic and channel factors, for customers and for suppliers', () => {
    const categories = new Set(pack.riskFactors.map((factor) => factor.category))
    expect([...categories].sort()).toEqual(['channel', 'customer', 'geographic', 'other', 'transaction'])
    const supplierOnly = pack.riskFactors.filter((factor) => AE_DPMS_RULE_CONTEXT[factor.id] === 'supplier').map((factor) => `${factor.id} ${id(factor.source)}`)
    expect(supplierOnly).toEqual([
      'dpms.supplier.counterparty_risk GS-048',
      'dpms.supplier.location_risk GS-051',
      'dpms.supplier.transaction_risk GS-052',
      'dpms.supplier.product_risk GS-053',
      'dpms.supplier.delivery_channel_risk GS-054',
    ])
    expect(AE_DPMS_RULE_CONTEXT['dpms.non_resident']).toBe('customer')
    // DP-108 speaks of customers funding mainly with cash equivalents.
    expect(AE_DPMS_RULE_CONTEXT['dpms.cash_equivalent_payment']).toBe('customer')
    for (const factor of pack.riskFactors) expect(AE_DPMS_RULE_CONTEXT[factor.id], factor.id).toBeDefined()
  })

  it('hides from everyone but the officer the factors that show a sanctions match or a report', () => {
    expect(pack.riskFactors.filter((factor) => factor.visibility === 'officer_only').map((factor) => factor.id)).toEqual([
      'dpms.partial_sanctions_match',
      'dpms.red_flags_recorded',
      'dpms.suspicion_reported',
    ])
    const shown = assessmentVisibleToAll(assessRisk(CASES['dpms.suspicion_reported'].input, pack))
    expect(shown).toMatchObject({ score: 0, rating: 'low', reasons: [], floors: [] })
    expect(pack.proceedRules.filter((rule) => rule.visibility === 'officer_only').map((rule) => rule.kind)).toEqual([
      'confirmed_sanctions_match',
      'sanctions_match_unresolved',
      'partial_match_suspended',
      'high_risk_country_hold',
    ])
    for (const rule of pack.proceedRules) {
      if (rule.visibility === 'all') expect(rule.text).not.toMatch(/sanction|match|FIU|report/i)
    }
    for (const factor of pack.riskFactors) {
      // Nothing anyone can see may say that a suspicion or a report is being weighed.
      if (factor.visibility === 'all') expect(factor.reason, factor.id).not.toMatch(/sanctions match|FIU|suspic|report/i)
    }
  })

  it('reports a gap, and skips the country factors, when no country list is supplied', () => {
    const result = assessRisk(subject({ highRiskCountries: undefined, parties: [one({ nationalityCountry: 'XX' })] }), pack)
    expect(result.reasons).toEqual([])
    expect(result.gaps.length).toBe(1)
  })
})

describe('ae.dpms pack: red flags', () => {
  const sectorRows = rows.filter((row) => row.source === GUIDANCE_DOCUMENTS['dpms-supplemental'].id && row.section.trim().startsWith('6'))

  it('pins the number of red flags, each with its own id, group and row', () => {
    expect(pack.redFlags).toHaveLength(94)
    const ids = pack.redFlags.map((flag) => flag.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const flag of pack.redFlags) {
      expect(flag.id).toMatch(/^dpms\.flag\.[a-z_]+\.\d+$/)
      expect(flag.group?.length ?? 0, flag.id).toBeGreaterThan(0)
      expect(flag.text.length, flag.id).toBeGreaterThan(20)
      expect(AE_DPMS_RULE_CONTEXT[flag.id], flag.id).toBeDefined()
    }
    const byCategory = (category: string): number => pack.redFlags.filter((flag) => flag.category === category).length
    expect({ customer: byCategory('customer_behaviour'), transaction: byCategory('transaction_behaviour'), geographic: byCategory('geographic') }).toEqual({
      customer: 64,
      transaction: 23,
      geographic: 7,
    })
  })

  it('cites every red flag row of section 6 of the sector guidance', () => {
    const cited = new Set(pack.redFlags.map((flag) => id(flag.source)))
    const listRows = sectorRows.filter((row) => row.id !== 'DP-123')
    expect(listRows.length).toBeGreaterThan(25)
    expect(listRows.filter((row) => !cited.has(row.id)).map((row) => row.id)).toEqual([])
    // The flags that do not come from the sector guidance: one from the
    // STR/SAR guidance, and the two lists of the gold regulations.
    expect([...cited].filter((requirementId) => !requirementId.startsWith('DP-')).sort()).toEqual(['GS-055', 'GS-056', 'GS-057', 'GS-058', 'SR-168'])
  })

  it('keeps supplier flags apart from customer flags', () => {
    const count = (context: string): number => pack.redFlags.filter((flag) => AE_DPMS_RULE_CONTEXT[flag.id] === context).length
    expect({ customer: count('customer'), supplier: count('supplier'), both: count('both') }).toEqual({ customer: 45, supplier: 40, both: 9 })
    for (const flag of pack.redFlags) {
      if (AE_DPMS_RULE_CONTEXT[flag.id] === 'supplier') expect(flag.group, flag.id).toMatch(/^Supplier|^Gold supply chain/)
    }
    const location = AE_DPMS_SUPPLY_CHAIN.redFlagGroups.find((group) => group.kind === 'location')
    const supplier = AE_DPMS_SUPPLY_CHAIN.redFlagGroups.find((group) => group.kind === 'supplier')
    expect(location?.redFlagIds).toHaveLength(5)
    expect(supplier?.redFlagIds).toHaveLength(6)
    for (const flagId of [...(location?.redFlagIds ?? []), ...(supplier?.redFlagIds ?? [])]) {
      expect(pack.redFlags.some((flag) => flag.id === flagId), flagId).toBe(true)
    }
  })

  it('never has the engine turn a red flag into a report', () => {
    const everyFlag = pack.redFlags.map((flag) => ({ flagId: flag.id, evidenceRefs: ['event:flag'] }))
    const result = assessRisk(
      { subjectType: 'party', subjectId: 'customer', parties: [cleanIndividual('customer')], redFlags: everyFlag, highRiskCountries: DEMO_COUNTRY_LIST },
      pack,
    )
    expect(result.reasons.map((reason) => reason.factorId)).toEqual(['dpms.red_flags_recorded'])
    expect(requiredReports(file(), [], pack, individual).reports).toEqual([])
  })
})

describe('ae.dpms pack: suppliers of a gold refiner', () => {
  const chain = AE_DPMS_SUPPLY_CHAIN
  const rowsOf = (items: { source: RuleSource }[]): string[] => items.map((item) => id(item.source))

  it('holds the five groups of supplier risk factors, each scored by a pack factor', () => {
    expect(chain.riskFactorGroups.map((group) => `${group.category} ${id(group.source)}`)).toEqual([
      'counterparty GS-048',
      'geographic GS-051',
      'transaction GS-052',
      'product GS-053',
      'delivery_channel GS-054',
    ])
    const factorIds = new Set(pack.riskFactors.map((factor) => factor.id))
    for (const group of chain.riskFactorGroups) {
      expect(group.items.length, group.id).toBeGreaterThan(0)
      expect(group.riskFactorIds.length, group.id).toBeGreaterThan(0)
      for (const factorId of group.riskFactorIds) expect(factorIds.has(factorId), factorId).toBe(true)
      expect(group.riskFactorIds[0]).toMatch(/^dpms\.supplier\./)
    }
  })

  it('holds the red-flag locations and suppliers, the enhanced due diligence items and the audit', () => {
    expect(chain.redFlagGroups.map((group) => `${group.kind} ${id(group.source)}`)).toEqual(['location GS-055', 'supplier GS-056'])
    expect(id(chain.enhancedDueDiligence.when.source)).toBe('GS-059')
    expect(rowsOf(chain.enhancedDueDiligence.conduct)).toEqual(['GS-060', 'GS-061'])
    expect(rowsOf(chain.enhancedDueDiligence.items)).toEqual(['GS-062', 'GS-064', 'GS-100', 'GS-063', 'GS-099'])
    expect(chain.enhancedDueDiligence.note).toContain('holds no row')
    expect(rowsOf(chain.audit)).toEqual(['GS-003', 'GS-072', 'GS-078', 'GS-074', 'GS-073', 'GS-080', 'GS-085', 'GS-082', 'GS-090'])
    expect(quoteOf('GS-072')).toMatch(/accredited/i)
    expect(rowsOf(chain.reporting)).toEqual(['GS-004', 'GS-076', 'GS-084', 'GS-083'])
    expect(rowsOf(chain.riskResponses)).toEqual(['GS-065', 'GS-066', 'GS-067', 'GS-069', 'GS-071'])
    expect(rowsOf(chain.supplierChecks)).toEqual(['GS-017', 'GS-020', 'GS-028', 'GS-029', 'GS-031', 'GS-032', 'GS-037', 'GS-030', 'GS-034', 'GS-035', 'GS-039'])
    expect(rowsOf(chain.records)).toEqual(['GS-036', 'GS-041'])
    // GS-041 says "should be kept": the restatement keeps the "should".
    expect(quoteOf('GS-041')).toMatch(/should be kept/)
    expect(chain.records.find((item) => item.id === 'five_years')?.text).toMatch(/should be kept/)
  })

  it('ships no list of areas or reviewers, and leaves the report to the officer', () => {
    const copy = JSON.stringify(chain, (key, value: unknown) => (key === 'quote' || key === 'url' ? undefined : value))
    expect(copy).not.toMatch(/https?:\/\//)
    expect(pack.gaps.find((gap) => gap.openQuestion === 45)?.text).toContain('No area list and no reviewer list is shipped')
    expect(chain.riskResponses.find((item) => item.id === 'terminate_and_report')?.text).toContain('An officer decides on the report')
  })

  it('holds the notice of Circular 02/2023 with no wording of its own', () => {
    expect(id(AE_DPMS_DATA_DISCLOSURE_NOTICE.source)).toBe('DP-200')
    expect(rowsById.get('DP-200')?.source).toBe(GUIDANCE_DOCUMENTS['circular-02-2023'].id)
    expect(pack.gaps.find((gap) => gap.openQuestion === 46)?.affects).toEqual(['data_disclosure_notice'])
  })
})

describe('ae.dpms pack: the other engine functions', () => {
  it('finds a checked individual complete and an unchecked company incomplete', () => {
    const done = cddCompleteness(cleanIndividual('customer'), pack)
    expect(done).toMatchObject({ partyId: 'customer', complete: true, missing: [] })
    const supplier: PartyGraph = {
      rootId: 'refinery',
      parties: [company('refinery', { displayName: 'Demo Refinery Supplier LLC', identityVerified: false }), person('owner', { identityVerified: false })],
      links: [owns('owner', 'refinery', 100)],
    }
    const open = cddCompleteness(supplier, pack)
    expect(open.complete).toBe(false)
    expect(open.missing.length).toBeGreaterThan(0)
    for (const item of open.missing) expect(item.source.kind).toBe('guidance')
    const arrangementGraph: PartyGraph = {
      rootId: 'trust',
      parties: [{ id: 'trust', kind: 'legal_arrangement', displayName: 'Demo Family Trust', identityVerified: true }],
      links: [],
    }
    expect(() => cddCompleteness(arrangementGraph, pack)).not.toThrow()
  })

  it('blocks on incomplete checks, a high rating, a confirmed match and anonymity-enhanced payment', () => {
    const cdd = [cddCompleteness(cleanIndividual('customer'), pack)]
    expect(canProceed({ rating: 'low', enhancedChecksRecorded: 0, cdd, payments: [cash(60_000)] }, pack).blockers).toEqual([])
    const kindsOf = (subject: Parameters<typeof canProceed>[0]): string[] => canProceed(subject, pack).blockers.map((blocker) => blocker.kind)
    expect(kindsOf({ rating: 'high', enhancedChecksRecorded: 0, cdd, payments: [] })).toEqual(['high_rating_needs_enhanced_checks'])
    expect(kindsOf({ rating: 'low', enhancedChecksRecorded: 0, cdd, payments: [payment({ method: 'virtual_asset', anonymityEnhanced: true })] })).toEqual([
      'anonymity_enhanced_payment',
    ])
    const incomplete = [cddCompleteness({ rootId: 'c', parties: [person('c', { identityVerified: false })], links: [] }, pack)]
    expect(kindsOf({ rating: 'low', enhancedChecksRecorded: 0, cdd: incomplete, payments: [] })).toContain('cdd_incomplete')
    const withMatch = canProceed(
      { rating: 'low', enhancedChecksRecorded: 0, cdd, payments: [], sanctionsDecisions: [{ kind: 'sanctions_match', id: 'm', partyId: 'customer', decision: 'confirmed' }] },
      pack,
    )
    expect(withMatch.blockers.map((blocker) => blocker.kind)).toContain('confirmed_sanctions_match')
    // Nothing about the match reaches anyone but the officer.
    expect(blockersVisibleToAll(withMatch, 'low').map((blocker) => blocker.kind)).not.toContain('confirmed_sanctions_match')
  })

  it('keeps records five years from the latest event', () => {
    expect(pack.retention).toMatchObject({ years: 5, from: 'latest_of' })
    expect(pack.retention?.events.map((event) => event.kind)).toEqual([
      'relationship_ended',
      'occasional_transaction_completed',
      'inspection_completed',
      'investigation_completed',
      'final_judgment',
      'entity_dissolved',
    ])
    expect(pack.retention?.supportingSources?.map(id)).toEqual(['GS-041', 'DP-198', 'DG-343', 'DP-028'])
    const result = retentionUntil(
      {
        events: [
          { kind: 'occasional_transaction_completed', occurredOn: '2026-12-09' },
          { kind: 'inspection_completed', occurredOn: '2027-03-01' },
        ],
      },
      pack,
    )
    expect(result.retainUntil).toBe('2032-03-01')
    expect(() => retentionUntil({ events: [] }, pack)).not.toThrow()
  })
})

describe('ae.dpms pack: gaps', () => {
  it('pins the open questions the pack rests on', () => {
    expect(pack.gaps.map((gap) => gap.openQuestion)).toEqual([6, 7, 9, 10, 11, 12, 13, 14, 27, 28, 29, 30, 31, 32, 34, 40, 41, 42, 43, 44, 45, 46])
  })

  it('points every gap at a question that exists, and at rules that exist', () => {
    const known = new Set<string>([
      ...listSourcedRules(pack).map((rule) => rule.id),
      ...PARTY_KINDS.flatMap((kind) => pack.requiredChecks[kind].map((check) => check.id)),
      ...pack.reportTypes.map((report) => report.code),
      AE_DPMS_DATA_DISCLOSURE_NOTICE.id,
      ...extraSources.map((extra) => extra.id),
    ])
    for (const gap of pack.gaps) {
      expect(openQuestionNumbers.has(gap.openQuestion), `question ${gap.openQuestion}`).toBe(true)
      expect(gap.text.length).toBeGreaterThan(40)
      for (const affected of gap.affects) expect(known.has(affected), `gap ${gap.openQuestion}: ${affected}`).toBe(true)
    }
    for (const number of [40, 41, 42, 43, 44, 45, 46]) expect(openQuestions).toMatch(new RegExp(`^\\| ${number} \\|`, 'm'))
  })
})
