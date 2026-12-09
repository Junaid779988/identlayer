import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  AE_CSP_DEFAULT_WEIGHTS,
  AE_CSP_RISK_METHODOLOGY_APPROVAL_SOURCE,
  AE_CSP_SERVICE_CONTROLS,
  AE_CSP_SERVICE_IDS,
  aeCsp,
} from './ae-csp'
import type { AeCspRiskFactorId } from './ae-csp'
import { GUIDANCE_DOCUMENTS } from './guidance-rows'
import { instrumentRank, listSourcedRules, PARTY_KINDS } from './types'
import type { PartyKind, RuleSource } from './types'
import { cddCompleteness } from '../engine/cdd'
import { cleanIndividual, company, DEMO_COUNTRY_LIST, deal, owns, payment, person } from '../engine/fixtures'
import { assertBuilt } from '../engine/guard'
import { traceOwnership } from '../engine/ownership'
import { blockersVisibleToAll, canProceed } from '../engine/proceed'
import { requiredReports } from '../engine/reports'
import type { DealFile } from '../engine/reports'
import { retentionUntil } from '../engine/retention'
import { assessmentVisibleToAll, assessRisk } from '../engine/risk'
import type { RiskSubject } from '../engine/risk'
import { evaluateTriggers } from '../engine/triggers'
import type { OfficerDecision, PartyGraph, PartyNode } from '../engine/types'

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

const pack = aeCsp
const W = AE_CSP_DEFAULT_WEIGHTS
const id = (source: RuleSource | undefined): string => (source?.kind === 'guidance' ? source.requirementId : '')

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

const serviceControls = AE_CSP_SERVICE_IDS.flatMap((service) =>
  AE_CSP_SERVICE_CONTROLS[service].map((control) => ({ service, control })),
)

describe('ae.csp pack: header', () => {
  it('is built, coloured iris and supervised by the Ministry', () => {
    expect(pack.id).toBe('ae.csp')
    expect(pack.status).toBe('built')
    expect(() => assertBuilt(pack)).not.toThrow()
    expect(pack.jurisdiction).toBe('AE')
    expect(pack.colourToken).toBe('iris')
    expect(pack.supervisor?.shortName).toBe('MoET')
    expect(pack.supervisor?.scope).toContain('Mainland and commercial free zones only')
    expect(pack.supervisor?.source).toMatchObject({ requirementId: 'DG-001' })
    expect(id(pack.supervisor?.source) && rowsById.get('DG-001')?.quote).toContain('trust and company service providers')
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
    expect([...cited].sort()).toEqual(pack.sources.map((source) => source.id).sort())
    expect(pack.sources.map((source) => source.id)).toEqual([
      'decree-law-10-2025',
      'cabinet-resolution-134-2025',
      'cabinet-resolution-74-2020',
      'circular-05-2021',
      'circular-02-2022',
      'circular-07-2025',
      'dnfbp-guidelines',
      'goaml-registration',
      'str-sar-guidance',
      'tcsp-supplemental',
    ])
  })
})

describe('ae.csp pack: sources', () => {
  it('cites a row of requirements.json, word for word, for every rule', () => {
    const found = listSourcedRules(pack).flatMap((rule) => problems(`${rule.ruleType} ${rule.id}`, rule.source))
    expect(found).toEqual([])
  })

  it('cites a row, word for word, for every service control and for the approval of the weights', () => {
    const found = serviceControls.flatMap(({ service, control }) => problems(`${service} ${control.id}`, control.source))
    expect(found).toEqual([])
    expect(problems('approval', AE_CSP_RISK_METHODOLOGY_APPROVAL_SOURCE)).toEqual([])
  })

  it('has no unconfirmed rule', () => {
    // Pinned: adding a rule with no row behind it must be deliberate.
    const unconfirmed = listSourcedRules(pack)
      .filter((rule) => rule.source.kind === 'unconfirmed')
      .map((rule) => `${rule.ruleType} ${rule.id}`)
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

  it('cites the law, the Executive Regulations or a cabinet resolution for the rules they state', () => {
    const byId = new Map(listSourcedRules(pack).map((rule) => [rule.id, rule.source]))
    const expected: [string, string, string][] = [
      ['scope.company_and_trust_services', 'executive_regulations', 'ER-019'],
      ['ae.csp.compliance_officer', 'executive_regulations', 'ER-087'],
      ['individual:identity', 'law', 'FL-051'],
      ['company:representatives', 'executive_regulations', 'ER-051'],
      ['company:screening', 'cabinet_resolution', 'TF-015'],
      ['company:beneficial_owners', 'executive_regulations', 'ER-055'],
      ['company:senior_managing_official', 'executive_regulations', 'ER-057'],
      ['legal_arrangement:arrangement_parties', 'executive_regulations', 'ER-058'],
      ['individual:source_of_wealth', 'executive_regulations', 'ER-067'],
      ['STR', 'law', 'FL-044'],
      ['suspicion.str', 'law', 'FL-044'],
      ['tfs.confirmed_match_report', 'cabinet_resolution', 'TF-021'],
      ['tfs.partial_match_report', 'circular', 'TF-048'],
      ['tfs.freeze_without_delay', 'cabinet_resolution', 'TF-018'],
      ['proceed.cdd_incomplete', 'executive_regulations', 'ER-038'],
      ['ae.csp.retention', 'executive_regulations', 'ER-100'],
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
    for (const { control } of serviceControls) worded.push({ id: control.id, text: control.text, source: control.source })
    const weak: string[] = []
    for (const item of worded) {
      if (!/\bmust\b|\bbarred\b|\bmay only\b/i.test(item.text)) continue
      const original = rowsById.get(id(item.source))
      const strong = /\bmust\b|\bshall\b|required|obliged|may only|mandatory|not permitted|prohibited|punished/i.test(
        `${original?.requirement ?? ''} ${original?.quote ?? ''}`,
      )
      if (!strong) weak.push(`${item.id} cites ${id(item.source)}`)
    }
    expect(weak).toEqual([])
  })

  it('ships no web address and no em dash in its own copy', () => {
    const text = readFileSync(fileURLToPath(new URL('./ae-csp.ts', import.meta.url)), 'utf8')
    expect(text).not.toMatch(/https?:\/\//)
    const copy = JSON.stringify({ pack, AE_CSP_SERVICE_CONTROLS }, (key, value: unknown) => (key === 'quote' ? undefined : value))
    expect(copy).not.toContain(String.fromCharCode(0x2014))
  })
})

describe('ae.csp pack: scope by service', () => {
  it('names the five services of Article 3(5), with no amount', () => {
    expect(pack.scope).toHaveLength(1)
    const rule = pack.scope[0]!
    expect(rule).toMatchObject({ thresholdAed: null, thresholdBasis: null })
    expect(rule.source).toMatchObject({ instrument: 'executive_regulations', requirementId: 'ER-019' })
    expect(rule.activities.map((activity) => activity.id)).toEqual([
      'formation_agent',
      'director_secretary_partner',
      'registered_office_or_address',
      'trustee',
      'nominee_shareholder',
    ])
    expect(rule.activities.map((activity) => activity.id)).toEqual([...AE_CSP_SERVICE_IDS])
    // The guidance rows that list the same five services stand behind it.
    expect(rule.supportingSources?.map(id)).toEqual(['TC-002', 'TC-003', 'TC-004', 'TC-005', 'TC-006', 'TC-007', 'TC-009'])
  })

  it('holds no AED amount anywhere: the sources give this sector none', () => {
    for (const trigger of pack.triggers) {
      expect(['cash_total_at_least', 'payment_total_at_least']).not.toContain(trigger.condition.kind)
    }
    expect(pack.reportTypes.map((report) => report.code)).not.toContain('REAR')
    expect(pack.reportTypes.map((report) => report.code)).not.toContain('DPMSR')
    const copy = JSON.stringify({ pack: { ...pack, sources: [] }, AE_CSP_SERVICE_CONTROLS }, (key, value: unknown) => (key === 'quote' ? undefined : value))
    expect(copy).not.toMatch(/AED\s*\d/)
  })

  it('lists sourced controls for every service, and for no other', () => {
    expect(Object.keys(AE_CSP_SERVICE_CONTROLS).sort()).toEqual([...AE_CSP_SERVICE_IDS].sort())
    const rowsOf = (service: (typeof AE_CSP_SERVICE_IDS)[number]): string[] => AE_CSP_SERVICE_CONTROLS[service].map((control) => id(control.source))
    expect(rowsOf('formation_agent')).toEqual(['TC-034', 'TC-035', 'TC-036', 'TC-037', 'TC-038'])
    expect(rowsOf('director_secretary_partner')).toEqual(['TC-039', 'TC-040', 'TC-041', 'TC-042', 'TC-043', 'TC-086', 'ER-107'])
    expect(rowsOf('registered_office_or_address')).toEqual(['TC-051', 'TC-052', 'TC-053'])
    expect(rowsOf('trustee')).toEqual(['TC-045', 'TC-046', 'TC-047', 'TC-048', 'TC-049', 'TC-086', 'ER-137', 'ER-109'])
    expect(rowsOf('nominee_shareholder')).toEqual(['TC-039', 'TC-040', 'TC-041', 'TC-042', 'TC-043', 'ER-107'])
    for (const service of AE_CSP_SERVICE_IDS) {
      const ids = AE_CSP_SERVICE_CONTROLS[service].map((control) => control.id)
      expect(new Set(ids).size, service).toBe(ids.length)
    }
  })

  it('states a day count in a service control only where the cited row prints it', () => {
    for (const { control } of serviceControls) {
      if (!/fifteen working days/.test(control.text)) continue
      expect(rowsById.get(id(control.source))?.quote, control.id).toMatch(/fifteen \(15\) Working Days/)
    }
    expect(serviceControls.filter(({ control }) => /fifteen working days/.test(control.text)).length).toBeGreaterThan(0)
  })
})

describe('ae.csp pack: required checks', () => {
  const kinds = (party: PartyKind): string[] => pack.requiredChecks[party].map((check) => check.spec.kind)

  it('gives nominee and trust arrangements their own checks', () => {
    expect(kinds('individual')).toEqual(['identity_verification', 'representative_verification', 'sanctions_screening', 'source_of_funds', 'source_of_wealth'])
    expect(kinds('company')).toEqual(expect.arrayContaining(['beneficial_ownership', 'senior_managing_official', 'nominee_disclosure']))
    expect(kinds('legal_arrangement')).toEqual(expect.arrayContaining(['arrangement_parties', 'beneficial_ownership', 'nominee_disclosure']))
    expect(kinds('individual')).not.toContain('nominee_disclosure')

    const nominee = pack.requiredChecks.company.find((check) => check.spec.kind === 'nominee_disclosure')
    // The check runs on every customer with a nominee in its structure, so it
    // cites the Guidelines row on such customers. The sector rows are about a
    // provider that supplies or arranges the nominee, and stand behind it.
    expect(nominee?.source).toMatchObject({ requirementId: 'DG-199' })
    expect(rowsById.get('DG-199')?.quote).toContain('identify and verify both the nominee and ultimate beneficial owner')
    expect(nominee?.supportingSources?.map(id)).toEqual(['TC-039', 'TC-040'])
    expect(rowsById.get('TC-039')?.section).toContain('Nominee Shareholders and Directors')
    expect(rowsById.get('TC-039')?.quote).toContain('TCSPs providing nominee services, or arranging for such services')

    const trust = pack.requiredChecks.legal_arrangement.find((check) => check.spec.kind === 'arrangement_parties')
    expect(trust?.source).toMatchObject({ requirementId: 'ER-058' })
    expect(trust?.supportingSources?.map(id)).toEqual(['ER-132', 'ER-059', 'TC-045', 'TC-046', 'DG-204'])
    expect(trust?.spec).toMatchObject({ requiredRoles: ['trustee', 'settlor', 'beneficiary'], verifiedIfRecorded: ['protector'] })
    expect(rowsById.get('TC-045')?.section).toContain('Trust and Foundation Services')
  })

  it('takes the 25% from the Executive Regulations, and the source of funds on every customer from the guidance', () => {
    const ownership = pack.requiredChecks.company.find((check) => check.spec.kind === 'beneficial_ownership')
    expect(ownership?.spec).toMatchObject({ thresholdPercent: 25 })
    expect(rowsById.get(id(ownership?.source))?.quote).toContain('25%')
    for (const kind of PARTY_KINDS) {
      const funds = pack.requiredChecks[kind].find((check) => check.spec.kind === 'source_of_funds')
      expect(funds?.appliesWhen).toBe('always')
      expect(funds?.source).toMatchObject({ instrument: 'guidance', requirementId: 'TC-021' })
      const wealth = pack.requiredChecks[kind].find((check) => check.spec.kind === 'source_of_wealth')
      expect(wealth?.appliesWhen).toBe('high_risk_or_pep')
      const categories = wealth?.spec.kind === 'source_of_wealth' ? wealth.spec.pepCategories : []
      expect(categories).not.toContain('domestic')
      expect(categories).not.toContain('former')
    }
  })
})

// ---------------------------------------------------------------------------
// Engine runs
// ---------------------------------------------------------------------------

const file = (payments = [payment()]): DealFile => ({ ...deal(), payments })
const context = { highRiskCountries: DEMO_COUNTRY_LIST }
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
  partyId: 'client',
  decision,
  officerUserId: 'officer-1',
  decidedOn: '2026-12-07',
  measureAppliedOn: '2026-12-07',
})

describe('ae.csp pack: triggers', () => {
  it('has the five triggers every DNFBP has, and no sector report', () => {
    expect(pack.triggers.map((trigger) => `${trigger.id} ${trigger.reportType} ${trigger.raisedBy}`)).toEqual([
      'hrc.high_risk_country HRC engine',
      'suspicion.str STR officer_decision',
      'suspicion.sar SAR officer_decision',
      'tfs.confirmed_match_report CNMR officer_decision',
      'tfs.partial_match_report PNMR officer_decision',
    ])
    expect(pack.reportTypes.map((report) => report.code)).toEqual(['STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR', 'AIF', 'AIFT', 'RFI', 'RFIT'])
    for (const report of pack.reportTypes) expect(report.fields).toBeNull()
  })

  it('fires every trigger, and nothing on a clean file', () => {
    const fired = new Set<string>()
    const clean = requiredReports(file(), [], pack, context)
    expect(clean.reports).toEqual([])

    // The engine trigger, from a payment and from a party.
    const byPayment = evaluateTriggers(deal(), [payment({ originCountry: 'XX' })], pack, context)
    expect(byPayment.fired.map((item) => item.triggerId)).toEqual(['hrc.high_risk_country'])
    expect(byPayment.fired[0]?.deadline).toBeNull()
    const byParty = evaluateTriggers(deal(), [payment()], pack, { ...context, parties: [{ id: 'client', incorporationCountry: 'ZZ' }] })
    expect(byParty.fired.map((item) => item.triggerId)).toEqual(['hrc.high_risk_country'])
    expect(byParty.fired[0]?.gaps.map((gap) => gap.openQuestion)).toEqual(expect.arrayContaining([12, 28]))
    for (const item of [...byPayment.fired, ...byParty.fired]) fired.add(item.triggerId)

    // The officer triggers, each from a recorded decision.
    const decisions = [suspicion('STR'), suspicion('SAR'), match('confirmed'), match('partial')]
    const result = requiredReports(file(), decisions, pack, context)
    for (const report of result.reports) for (const trigger of report.triggers) fired.add(trigger.triggerId)
    expect(result.reports.map((report) => report.reportType).sort()).toEqual(['CNMR', 'PNMR', 'SAR', 'STR'])
    expect(result.officerOnly).toBe(true)

    expect([...fired].sort()).toEqual(pack.triggers.map((trigger) => trigger.id).sort())
  })

  it('never lets the engine raise a suspicion or sanctions report', () => {
    const worst = file([payment({ method: 'cash', amountAed: 5_000_000, thirdPartyPayer: true }), payment({ method: 'virtual_asset' })])
    const types = requiredReports(worst, [], pack, context).reports.map((report) => report.reportType)
    expect(types).toEqual([])
    for (const trigger of pack.triggers) {
      if (['STR', 'SAR', 'CNMR', 'PNMR'].includes(trigger.reportType)) expect(trigger.raisedBy).toBe('officer_decision')
    }
  })

  it('holds the deadlines the sources state, and no other', () => {
    const result = requiredReports(file(), [suspicion('STR'), match('confirmed'), match('partial')], pack, context)
    const report = (code: string) => result.reports.find((item) => item.reportType === code)
    expect(report('STR')).toMatchObject({ withoutDelay: true, dueOn: null })
    expect(report('CNMR')).toMatchObject({ withoutDelay: true, dueOn: null })
    // Five business days from Monday 7 December 2026.
    expect(report('PNMR')?.dueOn).toBe('2026-12-14')
    for (const trigger of pack.triggers) {
      if (trigger.deadline?.kind === 'business_days') {
        expect(rowsById.get(id(trigger.deadlineSource))?.quote, trigger.id).toMatch(new RegExp(`\\b${trigger.deadline.days} business days`))
      }
      if (trigger.deadline?.kind === 'without_delay') expect(trigger.deadlineSource?.kind, trigger.id).toBe('guidance')
      for (const number of trigger.openQuestions) {
        expect(pack.gaps.some((gap) => gap.openQuestion === number), `${trigger.id} gap ${number}`).toBe(true)
      }
    }
    expect(pack.triggers.find((trigger) => trigger.id === 'hrc.high_risk_country')?.deadline).toBeNull()
    for (const code of ['HRC', 'HRCA']) {
      expect(pack.reportTypes.find((item) => item.code === code)?.holdAfterReporting?.workingDays).toBe(3)
    }
  })

  it('gives the sanctions steps in the order the sources give them', () => {
    const result = requiredReports(file(), [match('confirmed'), match('partial')], pack, context)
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

describe('ae.csp pack: risk factors', () => {
  function subject(overrides: Partial<RiskSubject> = {}): RiskSubject {
    return {
      subjectType: 'party',
      subjectId: 'client',
      parties: [cleanIndividual('client')],
      payments: [payment()],
      highRiskCountries: DEMO_COUNTRY_LIST,
      ...overrides,
    }
  }
  const one = (overrides: Partial<PartyNode>): PartyGraph => ({ rootId: 'client', parties: [person('client', overrides)], links: [] })
  const observed = (code: NonNullable<RiskSubject['observations']>[number]['code'], ref: string): RiskSubject =>
    subject({ observations: [{ code, evidenceRefs: [ref] }] })
  const layered: PartyGraph = {
    rootId: 'top',
    parties: [company('top'), company('mid'), person('p')],
    links: [owns('mid', 'top', 100), owns('p', 'mid', 100)],
  }
  const withNominee: PartyGraph = {
    rootId: 'co',
    parties: [company('co'), person('nom'), person('real')],
    links: [owns('nom', 'co', 100, { id: 'nominee-link', isNominee: true, nomineeForId: 'real' })],
  }

  /** One minimal subject per factor: it must make that factor apply, and no other. */
  const CASES: Record<AeCspRiskFactorId, { input: RiskSubject; evidence: string }> = {
    'csp.financial_profile_mismatch': { input: observed('financial_profile_mismatch', 'event:1'), evidence: 'event:1' },
    'csp.complex_or_layered_structure': { input: subject({ parties: [layered] }), evidence: 'party:top' },
    'csp.nominee_arrangement': { input: subject({ parties: [withNominee] }), evidence: 'link:nominee-link' },
    'csp.control_through_third_party': { input: observed('acts_through_third_party', 'event:2'), evidence: 'event:2' },
    'csp.pep': { input: subject({ parties: [one({ pep: { category: 'foreign', evidenceRefs: ['event:pep'] } })] }), evidence: 'event:pep' },
    'csp.pep_domestic_or_former': { input: subject({ parties: [one({ pep: { category: 'former' } })] }), evidence: 'party:client' },
    'csp.high_risk_jurisdiction': { input: subject({ parties: [one({ nationalityCountry: 'XX' })] }), evidence: 'party:client' },
    'csp.foreign_legal_person': {
      input: subject({ parties: [{ rootId: 'co', parties: [company('co', { incorporationCountry: 'QQ' }), person('p')], links: [owns('p', 'co', 100)] }] }),
      evidence: 'party:co',
    },
    'csp.non_resident': { input: subject({ parties: [one({ residenceCountry: 'QQ' })] }), evidence: 'party:client' },
    'csp.unexplained_urgency': { input: observed('unusual_urgency_or_funding_pattern', 'event:3'), evidence: 'event:3' },
    'csp.funds_not_traceable': { input: observed('funds_not_traceable', 'event:4'), evidence: 'event:4' },
    'csp.third_party_payer': { input: subject({ payments: [payment({ id: 'tp-1', thirdPartyPayer: true })] }), evidence: 'payment:tp-1' },
    'csp.virtual_asset': { input: subject({ payments: [payment({ id: 'va-1', method: 'virtual_asset' })] }), evidence: 'payment:va-1' },
    'csp.footprint_does_not_fit': { input: observed('funds_from_unconnected_jurisdiction', 'event:5'), evidence: 'event:5' },
    'csp.payment_high_risk_country': { input: subject({ payments: [payment({ id: 'hr-1', originCountry: 'ZZ' })] }), evidence: 'payment:hr-1' },
    'csp.non_face_to_face': { input: subject({ parties: [one({ onboardingChannel: 'non_face_to_face' })] }), evidence: 'party:client' },
    'csp.introduced_by_intermediary': { input: observed('introduced_by_intermediary', 'event:6'), evidence: 'event:6' },
    'csp.partial_sanctions_match': {
      input: subject({ sanctionsDecisions: [{ kind: 'sanctions_match', id: 'm-1', partyId: 'client', decision: 'undecided' }] }),
      evidence: 'match_decision:m-1',
    },
    'csp.red_flags_recorded': {
      input: subject({ redFlags: [{ flagId: aeCsp.redFlags[0]!.id, evidenceRefs: ['event:7'] }] }),
      evidence: 'event:7',
    },
    'csp.suspicion_reported': { input: subject({ suspicionReported: { evidenceRefs: ['event:8'] } }), evidence: 'event:8' },
  }

  it('scores a clean customer at zero', () => {
    const result = assessRisk(subject(), pack)
    expect(result).toMatchObject({ score: 0, rating: 'low', reasons: [], packId: 'ae.csp', packVersion: pack.version })
  })

  for (const factorId of Object.keys(CASES) as AeCspRiskFactorId[]) {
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

  it('has a case for every factor, and takes every weight from the named defaults', () => {
    expect(pack.riskFactors.map((factor) => factor.id).sort()).toEqual(Object.keys(W).sort())
    expect(Object.keys(CASES).sort()).toEqual(Object.keys(W).sort())
    for (const factor of pack.riskFactors) {
      expect(factor.weight).toBe(W[factor.id as AeCspRiskFactorId])
      expect(factor.weight).toBeGreaterThan(0)
    }
    // The weights are identlayer defaults: the row cited is the one that
    // makes senior management approve the method.
    expect(id(AE_CSP_RISK_METHODOLOGY_APPROVAL_SOURCE)).toBe('DG-175')
    expect(AE_CSP_RISK_METHODOLOGY_APPROVAL_SOURCE.kind === 'guidance' ? AE_CSP_RISK_METHODOLOGY_APPROVAL_SOURCE.quote : '').toContain(
      'formally approved by senior management',
    )
    const text = readFileSync(fileURLToPath(new URL('./ae-csp.ts', import.meta.url)), 'utf8')
    expect(text).toContain('These numbers are identlayer defaults. The guidance lists risk factors and\n * gives no weights.')
  })

  it('sets a minimum rating only where a row requires enhanced checks', () => {
    const floors = pack.riskFactors.filter((factor) => factor.minimumRating).map((factor) => `${factor.id} ${id(factor.minimumRating?.source)}`)
    expect(floors).toEqual([
      'csp.pep DG-226',
      'csp.high_risk_jurisdiction ER-094',
      'csp.payment_high_risk_country DG-236',
      'csp.suspicion_reported DG-328',
    ])
    expect(assessRisk(CASES['csp.pep'].input, pack).rating).toBe('high')
    expect(assessRisk(CASES['csp.pep_domestic_or_former'].input, pack).rating).toBe('medium')
    // A foreign customer is scored, not forced to high (open question 37).
    expect(assessRisk(CASES['csp.non_resident'].input, pack).rating).toBe('low')
    expect(assessRisk(CASES['csp.foreign_legal_person'].input, pack).rating).toBe('low')
  })

  it('covers customer, transaction, geographic and channel factors', () => {
    const categories = new Set(pack.riskFactors.map((factor) => factor.category))
    expect([...categories].sort()).toEqual(['channel', 'customer', 'geographic', 'other', 'transaction'])
  })

  it('hides from everyone but the officer the factors that show a sanctions match or a report', () => {
    expect(pack.riskFactors.filter((factor) => factor.visibility === 'officer_only').map((factor) => factor.id)).toEqual([
      'csp.partial_sanctions_match',
      'csp.red_flags_recorded',
      'csp.suspicion_reported',
    ])
    const shown = assessmentVisibleToAll(assessRisk(CASES['csp.suspicion_reported'].input, pack))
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
  })

  it('reports a gap, and skips the country factors, when no country list is supplied', () => {
    const result = assessRisk(subject({ highRiskCountries: undefined, parties: [one({ nationalityCountry: 'XX' })] }), pack)
    expect(result.reasons).toEqual([])
    expect(result.gaps.length).toBe(1)
  })
})

describe('ae.csp pack: red flags', () => {
  const sectorRows = rows.filter((row) => row.source === 'tcsp-supplemental' && row.requirement.startsWith('Red flag'))

  it('cites every red flag row of the sector guidance, and four more from the STR/SAR guidance', () => {
    expect(sectorRows).toHaveLength(81)
    const cited = new Set(pack.redFlags.map((flag) => id(flag.source)))
    expect(sectorRows.filter((row) => !cited.has(row.id)).map((row) => row.id)).toEqual([])
    expect([...cited].filter((requirementId) => !requirementId.startsWith('TC-')).sort()).toEqual(['SR-318', 'SR-319', 'SR-320', 'SR-321'])
    for (const requirementId of ['SR-318', 'SR-319', 'SR-320', 'SR-321']) {
      expect(rowsById.get(requirementId)?.section.startsWith('9.3')).toBe(true)
    }
  })

  it('has 91 flags with their own ids: one per row, except the two rows that hold several', () => {
    expect(pack.redFlags).toHaveLength(91)
    expect(new Set(pack.redFlags.map((flag) => flag.id)).size).toBe(91)
    const perRow = new Map<string, number>()
    for (const flag of pack.redFlags) perRow.set(id(flag.source), (perRow.get(id(flag.source)) ?? 0) + 1)
    expect([...perRow].filter(([, count]) => count > 1)).toEqual([
      ['TC-116', 6],
      ['TC-157', 2],
    ])
  })

  it('files each flag under the section its row comes from', () => {
    for (const flag of pack.redFlags) {
      const section = flag.source.kind === 'guidance' ? flag.source.section : ''
      if (section.includes('8.2. Transaction Behaviour')) expect(flag.category, flag.id).toBe('transaction_behaviour')
      else if (flag.category === 'geographic') expect(flag.group, flag.id).toBe('Foreign incorporation in high-risk jurisdictions')
      else expect(flag.category, flag.id).toBe('customer_behaviour')
      expect(flag.text.trim().endsWith('.'), flag.id).toBe(true)
      expect(flag.text, flag.id).not.toMatch(/\b(CSP|EDD|AML|PEP)s?\b/)
    }
    expect([...new Set(pack.redFlags.map((flag) => flag.group))]).toHaveLength(15)
  })
})

describe('ae.csp pack: the engine runs against it', () => {
  it('finds nothing missing for a fully checked individual', () => {
    const result = cddCompleteness(cleanIndividual('client'), pack)
    expect(result).toMatchObject({ complete: true, missing: [], ownership: null })
  })

  it('asks for the source of funds of every customer', () => {
    const result = cddCompleteness({ rootId: 'client', parties: [person('client')], links: [] }, pack)
    expect(result.complete).toBe(false)
    expect(result.missing.map((item) => item.checkId)).toEqual(['source_of_funds'])
    expect(id(result.missing[0]?.source)).toBe('TC-021')
  })

  it('asks for the owner behind a nominee, under the nominee check', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { sourceOfFunds: { verified: true } }), person('nom')],
      links: [owns('nom', 'co', 100, { isNominee: true })],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.complete).toBe(false)
    const items = result.missing.filter((item) => item.checkId === 'nominees')
    expect(items.length).toBeGreaterThan(0)
    expect(items.map((item) => id(item.source))).toEqual(items.map(() => 'DG-199'))
    expect(items.some((item) => /owner behind/.test(item.text))).toBe(true)
  })

  it('is satisfied once the nominee and the owner behind them are both verified', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { sourceOfFunds: { verified: true } }), person('nom'), person('real')],
      links: [owns('nom', 'co', 100, { isNominee: true, nomineeForId: 'real' })],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.missing.filter((item) => item.checkId === 'nominees')).toEqual([])
    expect(traceOwnership(graph, 25).nominees).toHaveLength(1)
  })

  it('asks for the settlor and the beneficiaries of a trust, and verifies a protector when one is recorded', () => {
    const trust: PartyNode = { ...company('trust'), kind: 'legal_arrangement', displayName: 'Demo Trust', sourceOfFunds: { verified: true } }
    const bare: PartyGraph = {
      rootId: 'trust',
      parties: [trust, person('trustee'), person('protector', { identityVerified: false })],
      links: [
        { id: 'l-trustee', entityId: 'trust', holderId: 'trustee', role: 'trustee' },
        { id: 'l-protector', entityId: 'trust', holderId: 'protector', role: 'protector' },
      ],
    }
    const result = cddCompleteness(bare, pack)
    const items = result.missing.filter((item) => item.checkId === 'arrangement_parties')
    expect(items.map((item) => id(item.source))).toEqual(items.map(() => 'ER-058'))
    const text = items.map((item) => item.text).join(' ')
    expect(text).toMatch(/settlor/)
    expect(text).toMatch(/beneficiaries/)
    expect(text).toMatch(/protector/)
    expect(text).not.toMatch(/Record the trustee/)
  })

  it('blocks on incomplete checks and on a high rating, and never chooses for the officer', () => {
    const incomplete = cddCompleteness({ rootId: 'client', parties: [person('client', { identityVerified: false })], links: [] }, pack)
    const options = canProceed({ rating: 'high', enhancedChecksRecorded: 0, cdd: [incomplete], payments: [] }, pack)
    expect(options.blockers.map((blocker) => blocker.kind).sort()).toEqual(['cdd_incomplete', 'high_rating_needs_enhanced_checks'])
    expect(blockersVisibleToAll(options, 'high').length).toBe(2)

    const clean = canProceed({ rating: 'low', enhancedChecksRecorded: 0, cdd: [cddCompleteness(cleanIndividual('client'), pack)], payments: [payment()] }, pack)
    expect(clean.blockers).toEqual([])
    expect(clean.officerMayChoose.length).toBeGreaterThan(0)

    const confirmed = canProceed(
      {
        rating: 'low',
        enhancedChecksRecorded: 0,
        cdd: [cddCompleteness(cleanIndividual('client'), pack)],
        payments: [],
        sanctionsDecisions: [{ kind: 'sanctions_match', id: 'm', partyId: 'client', decision: 'confirmed', officerUserId: 'o', decidedOn: '2026-12-07' }],
      },
      pack,
    )
    expect(confirmed.blockers.map((blocker) => blocker.kind)).toContain('confirmed_sanctions_match')
    expect(blockersVisibleToAll(confirmed, 'low')).toEqual([])
  })

  it('keeps records five years from the latest of six events', () => {
    expect(pack.retention).toMatchObject({ years: 5, from: 'latest_of' })
    expect(pack.retention?.events.map((event) => event.kind)).toEqual([
      'relationship_ended',
      'occasional_transaction_completed',
      'inspection_completed',
      'investigation_completed',
      'final_judgment',
      'entity_dissolved',
    ])
    // Article 41(3) is a trustee's own duty with its own start date. It is a
    // service control, not a source of the general rule.
    expect(pack.retention?.supportingSources?.map(id)).toEqual(['DG-343', 'TC-028'])
    expect(listSourcedRules(pack).filter((rule) => rule.id.startsWith('ae.csp.retention')).map((rule) => id(rule.source))).not.toContain('ER-137')
    expect(AE_CSP_SERVICE_CONTROLS.trustee.map((control) => id(control.source))).toContain('ER-137')
    const result = retentionUntil(
      {
        events: [
          { kind: 'relationship_ended', occurredOn: '2026-01-10' },
          { kind: 'entity_dissolved', occurredOn: '2026-03-01' },
        ],
      },
      pack,
    )
    expect(result.retainUntil).toBe('2031-03-01')
    expect(id(result.source)).toBe('ER-100')
    expect(retentionUntil({ events: [] }, pack).retainUntil).toBeNull()
  })
})

describe('ae.csp pack: gaps', () => {
  it('pins the list of gaps, so none is added or dropped silently', () => {
    // 36 to 39 were opened with this pack on 9 December 2026. The others are
    // the questions of the real estate pack that also qualify these rules.
    expect(pack.gaps.map((gap) => gap.openQuestion)).toEqual([6, 7, 9, 10, 11, 12, 13, 14, 27, 28, 29, 30, 31, 32, 34, 35, 36, 37, 38, 39])
    for (const gap of pack.gaps) {
      expect(openQuestionNumbers.has(gap.openQuestion), `question ${gap.openQuestion}`).toBe(true)
      expect(gap.text.trim()).not.toBe('')
    }
  })

  it('wrote the four new questions into docs/OPEN_QUESTIONS.md', () => {
    const line = (number: number): string => new RegExp(`^\\| ${number} \\|.*$`, 'm').exec(openQuestions)?.[0] ?? ''
    expect(line(36)).toContain('source of funds')
    expect(line(37)).toContain('foreign client')
    expect(line(38)).toContain('unit of work')
    expect(line(39)).toContain('nominee or the trustee')
    for (const number of [36, 37, 38, 39]) expect(line(number)).toContain('Company service providers')
  })

  it('points every gap at rules, report types or factors that exist', () => {
    const known = new Set<string>([
      ...listSourcedRules(pack).map((rule) => rule.id),
      ...PARTY_KINDS.flatMap((kind) => pack.requiredChecks[kind].map((check) => check.id)),
    ])
    for (const gap of pack.gaps) {
      expect(gap.affects.length, `question ${gap.openQuestion}`).toBeGreaterThan(0)
      for (const affected of gap.affects) expect(known.has(affected), `question ${gap.openQuestion}: ${affected}`).toBe(true)
    }
  })
})

// ---------------------------------------------------------------------------
// Added by the independent review of the pack
// ---------------------------------------------------------------------------

describe('ae.csp pack: review of wording against the sources', () => {
  it('says "must" in a service control only for the rows that say must or shall, and "should" or "expected" for the rest', () => {
    const unique = new Map(serviceControls.map(({ control }) => [control.id, control]))
    const strong = [...unique.values()].filter((control) => /\bmust\b/.test(control.text)).map((control) => `${control.id} ${id(control.source)}`)
    expect(strong.sort()).toEqual(
      [
        'nominee.owner_behind TC-039',
        'nominee.agreement TC-040',
        'trust.parties TC-045',
        'trust.purpose_assets_control TC-046',
        'nominee.own_disclosure ER-107',
        'trustee.own_records ER-137',
        'trustee.own_disclosure ER-109',
      ].sort(),
    )
    for (const control of unique.values()) {
      if (/\bmust\b/.test(control.text)) continue
      // The guidance words these as "should" or "expected". A bare
      // instruction would read as a duty the row does not state.
      expect(control.text, control.id).toMatch(/\bshould\b|\bexpected\b/)
    }
  })

  // The retrieved source text sits beside the repository. Where it is not
  // present the rows of requirements.json, checked above, stand alone.
  const sectorGuidancePath = `${root}../identlayer-m0/sources/tcsp-supplemental-guidance-2026.txt`
  it.skipIf(!existsSync(sectorGuidancePath))('finds in the sector guidance itself the "must", "should" and "expected" its controls repeat', () => {
    const text = readFileSync(sectorGuidancePath, 'utf8').replace(/\s+/g, ' ')
    expect(text).toContain('TCSPs providing nominee services, or arranging for such services, must ensure full transparency')
    expect(text).toContain('TCSPs must ensure that all relevant parties to the arrangement are identified and verified')
    expect(text).toContain('the mechanism by which control is exercised must be established and documented')
    // The rows worded as "should" or "expected" in the guidance.
    expect(text).toContain('TCSPs are expected to apply enhanced scrutiny at the point of company formation')
    expect(text).toContain('TCSPs should ensure that beneficial ownership is identified and verified across all layers')
    expect(text).toContain('TCSPs should also ensure that trust deeds or equivalent documentation are reviewed in detail')
    expect(text).toContain('TCSPs should ensure that the provision of such services is not treated as a purely administrative function')
    expect(text).toContain('TCSPs should maintain awareness of how the entity is being used')
  })

  it('does not say checks must be finished before a relationship starts: the Executive Regulations say before or during', () => {
    expect(rowsById.get('ER-038')?.quote).toContain('before or during the establishment of a Business Relationship')
    const identity = pack.requiredChecks.individual.find((check) => check.id === 'identity')
    expect(identity?.text).toContain('before or while the relationship is set up')
    const blocker = pack.proceedRules.find((rule) => rule.kind === 'cdd_incomplete')
    expect(blocker?.source).toMatchObject({ requirementId: 'ER-038' })
    expect(blocker?.text).toContain('before or while a relationship is set up')
    expect(blocker?.text).not.toMatch(/must be finished before the relationship starts/)
  })

  it('words the step taken from a "should" row of the guidance as should, inside a check sourced to the regulations', () => {
    const ownership = pack.requiredChecks.company.find((check) => check.id === 'beneficial_owners')
    expect(ownership?.text).toContain('should be resolved before an entity is set up')
    expect(rowsById.get('TC-036')?.quote).toContain('TCSPs should ensure')
    const flags = pack.riskFactors.find((factor) => factor.id === 'csp.red_flags_recorded')
    expect(flags?.reason).toContain('may be warranted')
    expect(flags?.reason).not.toMatch(/calls for/)
  })

  it('keeps "frequent" in the flag on changes after a sanctions designation', () => {
    const flag = pack.redFlags.find((item) => item.id === 'csp.flag.TC-139')
    expect(rowsById.get('TC-139')?.quote).toMatch(/^Frequent changes/)
    expect(flag?.text).toMatch(/^Frequent changes/)
  })

  it('states the limits the Executive Regulations put on the duties of a trustee', () => {
    const control = (controlId: string) => AE_CSP_SERVICE_CONTROLS.trustee.find((item) => item.id === controlId)
    expect(control('trustee.own_records')?.text).toContain('established or managed in the UAE')
    expect(rowsById.get('ER-137')?.requirement).toContain('established or managed in the State')
    expect(control('trustee.own_disclosure')?.text).toContain('one-off transaction above the threshold')
    expect(rowsById.get('ER-109')?.quote).toContain('Occasional Transaction exceeding the prescribed threshold')
  })

  it('cites only rows written for every DNFBP, for this sector or for nominees and trustees', () => {
    const allowed = /^(FL|ER|TF|DG|SR|GA|TC)-\d+$/
    const cited = [
      ...listSourcedRules(pack).map((rule) => rule.source),
      ...serviceControls.map(({ control }) => control.source),
    ]
    for (const source of cited) {
      const requirementId = id(source)
      expect(requirementId, requirementId).toMatch(allowed)
      const original = rows.find((row) => row.id === requirementId) as (RequirementRow & { applies_to?: string }) | undefined
      // No row written only for real estate, precious metals or auditors.
      const appliesTo = original?.applies_to ?? ''
      const otherSector = /real estate|REAB|precious|DPMS|accountant|auditor|IAA/i.test(appliesTo)
      expect(otherSector && !/TCSP|trust and compan/i.test(appliesTo), `${requirementId}: ${appliesTo}`).toBe(false)
    }
    // The four red flags taken from the STR/SAR guidance are its list for this sector.
    for (const requirementId of ['SR-318', 'SR-319', 'SR-320', 'SR-321']) {
      const original = rows.find((row) => row.id === requirementId) as (RequirementRow & { applies_to?: string }) | undefined
      expect(original?.applies_to).toBe('Trust and corporate service providers')
    }
  })

  it('holds no day count, hour count or percentage that its cited row does not print', () => {
    const numbers: [string, string, RegExp][] = []
    for (const trigger of pack.triggers) {
      for (const other of trigger.otherStatedDeadlines ?? []) {
        if (other.deadline?.kind === 'business_days') {
          const words = ['zero', 'one', 'two', 'three', 'four', 'five'][other.deadline.days] ?? ''
          numbers.push([`${trigger.id} other`, id(other.source), new RegExp(`\\b(${other.deadline.days}|${words})\\b`, 'i')])
        }
      }
    }
    for (const rule of pack.sanctionsRules) {
      if (rule.withinHours !== undefined) {
        const behind = [rule.source, ...(rule.supportingSources ?? [])].map((source) => rowsById.get(id(source))?.quote ?? '').join(' ')
        expect(behind, rule.id).toMatch(new RegExp(`\\b${rule.withinHours} hours`, 'i'))
      }
    }
    for (const report of pack.reportTypes) {
      if (report.holdAfterReporting) numbers.push([`${report.code} hold`, id(report.holdAfterReporting.source), /three working days/])
    }
    for (const [label, requirementId, pattern] of numbers) {
      const original = rowsById.get(requirementId)
      expect(`${original?.quote ?? ''} ${original?.requirement ?? ''}`, `${label} ${requirementId}`).toMatch(pattern)
    }
    expect(numbers.length).toBeGreaterThan(5)
    // The only deadline with a day count that the engine counts.
    expect(pack.triggers.filter((trigger) => trigger.deadline?.kind === 'business_days').map((trigger) => trigger.id)).toEqual(['tfs.partial_match_report'])
    // Suspicion reports have no day count in any source read.
    for (const triggerId of ['suspicion.str', 'suspicion.sar']) {
      expect(pack.triggers.find((trigger) => trigger.id === triggerId)?.deadline).toEqual({ kind: 'without_delay' })
    }
  })
})

describe('ae.csp pack: nothing shown outside the officer view reveals a report', () => {
  const WORDS = /sanction|\bmatch|FIU|\breport|suspic|freez|goAML|red flag/i
  const graph = (overrides: Partial<PartyNode> = {}): PartyGraph => ({ rootId: 'client', parties: [person('client', { sourceOfFunds: { verified: true }, ...overrides })], links: [] })

  it('hides recorded red flags, whose evidence would name the flag', () => {
    const sanctionsFlag = pack.redFlags.find((flag) => id(flag.source) === 'TC-125')
    expect(sanctionsFlag?.text).toMatch(/sanctions or watchlists/)
    const full = assessRisk(
      { subjectType: 'party', subjectId: 'client', parties: [graph()], redFlags: [{ flagId: sanctionsFlag!.id, evidenceRefs: ['event:flag'] }] },
      pack,
    )
    expect(full.reasons.map((reason) => reason.factorId)).toEqual(['csp.red_flags_recorded'])
    expect(full.score).toBe(W['csp.red_flags_recorded'])
    const shown = assessmentVisibleToAll(full)
    expect(shown).toMatchObject({ score: 0, rating: 'low', reasons: [], floors: [] })
    expect(JSON.stringify(shown)).not.toContain(sanctionsFlag!.id)
    // The guidance has the compliance officer weigh the flags to decide whether to report.
    expect(rowsById.get('TC-113')?.quote).toContain('does not automatically imply')
  })

  it('shows the same view whether or not a match, a flag or a reported suspicion sits on the file', () => {
    const base: RiskSubject = {
      subjectType: 'party',
      subjectId: 'client',
      parties: [graph({ residenceCountry: 'QQ', onboardingChannel: 'non_face_to_face' })],
      payments: [payment({ id: 'p-1', thirdPartyPayer: true })],
      highRiskCountries: DEMO_COUNTRY_LIST,
    }
    const loaded: RiskSubject = {
      ...base,
      redFlags: pack.redFlags.slice(0, 5).map((flag) => ({ flagId: flag.id, evidenceRefs: ['event:f'] })),
      sanctionsDecisions: [
        { kind: 'sanctions_match', id: 'm-1', partyId: 'client', decision: 'partial', officerUserId: 'o', decidedOn: '2026-12-07' },
        { kind: 'sanctions_match', id: 'm-2', partyId: 'client', decision: 'undecided' },
      ],
      suspicionReported: { evidenceRefs: ['event:s'] },
    }
    const quiet = assessmentVisibleToAll(assessRisk(base, pack))
    const hidden = assessmentVisibleToAll(assessRisk(loaded, pack))
    expect(hidden).toEqual(quiet)
    expect(assessRisk(loaded, pack).rating).toBe('high')
    expect(quiet.reasons.length).toBe(3)
    for (const reason of hidden.reasons) expect(`${reason.reason} ${reason.evidenceRefs.join(' ')}`, reason.factorId).not.toMatch(WORDS)
    for (const floor of hidden.floors) expect(floor.text, floor.factorId).not.toMatch(WORDS)
  })

  it('has no word of a report, a match or a flag in any reason, floor or blocker marked for everyone', () => {
    for (const factor of pack.riskFactors) {
      if (factor.visibility !== 'all') continue
      expect(factor.reason, factor.id).not.toMatch(WORDS)
      if (factor.minimumRating) expect(factor.minimumRating.text, factor.id).not.toMatch(WORDS)
      // The row shown with the reason must not speak of a report either.
      expect(factor.source.kind === 'guidance' ? factor.source.quote : '', factor.id).not.toMatch(/FIU|STR|SAR|goAML/)
    }
    for (const rule of pack.proceedRules) {
      if (rule.visibility !== 'all') continue
      expect(rule.text, rule.id).not.toMatch(WORDS)
      expect(rule.source.kind === 'guidance' ? rule.source.quote : '', rule.id).not.toMatch(/FIU|Suspicious|STR|SAR|goAML/)
    }
    // Every factor or blocker that rests on a match, a flag or a report is officer only.
    for (const factor of pack.riskFactors) {
      const kind = factor.condition.kind
      if (kind === 'partial_sanctions_match' || kind === 'red_flags_recorded' || kind === 'suspicion_reported') {
        expect(factor.visibility, factor.id).toBe('officer_only')
      }
    }
    for (const rule of pack.proceedRules) {
      if (/sanctions|high_risk_country_hold|partial_match/.test(rule.kind)) expect(rule.visibility, rule.id).toBe('officer_only')
    }
  })

  it('shows no blocker that gives away a match or a hold, whatever sits on the file', () => {
    const cdd = [cddCompleteness(graph(), pack)]
    const options = canProceed(
      {
        rating: 'high',
        enhancedChecksRecorded: 0,
        cdd,
        payments: [],
        sanctionsDecisions: [
          { kind: 'sanctions_match', id: 'm-1', partyId: 'client', decision: 'confirmed', officerUserId: 'o', decidedOn: '2026-12-07' },
          { kind: 'sanctions_match', id: 'm-2', partyId: 'client', decision: 'partial', officerUserId: 'o', decidedOn: '2026-12-07' },
          { kind: 'sanctions_match', id: 'm-3', partyId: 'client', decision: 'undecided' },
        ],
        holds: [{ reportType: 'HRC', reportedOn: '2026-12-07' }],
        reportsNotYetMade: ['HRCA'],
        asOf: '2026-12-08',
      },
      pack,
    )
    expect(options.blockers.map((blocker) => blocker.kind).sort()).toEqual([
      'confirmed_sanctions_match',
      'high_rating_needs_enhanced_checks',
      'high_risk_country_hold',
      'high_risk_country_hold',
      'partial_match_suspended',
      'sanctions_match_unresolved',
    ])
    expect(options.officerMayChoose).toEqual(['decline', 'exit_relationship'])
    // The viewer is shown a low rating, so even the high-rating blocker is held back.
    expect(blockersVisibleToAll(options, 'low')).toEqual([])
    const shown = blockersVisibleToAll(options, 'high')
    expect(shown.map((blocker) => blocker.kind)).toEqual(['high_rating_needs_enhanced_checks'])
    for (const blocker of shown) expect(blocker.text).not.toMatch(WORDS)
  })

  it('marks the whole result of requiredReports as officer only, with or without a decision', () => {
    expect(requiredReports(file(), [], pack, context).officerOnly).toBe(true)
    const result = requiredReports(file([payment({ originCountry: 'XX' })]), [suspicion('SAR')], pack, context)
    expect(result.officerOnly).toBe(true)
    for (const report of result.reports) expect(report.officerOnly).toBe(true)
  })
})

describe('ae.csp pack: edge cases of the triggers', () => {
  const fired = (payments: Parameters<typeof evaluateTriggers>[1], ctx: Parameters<typeof evaluateTriggers>[3] = context) =>
    evaluateTriggers(deal(), payments, pack, ctx)

  it('fires nothing for a service with no payment and no party from a listed country', () => {
    expect(fired([])).toEqual({ fired: [], gaps: [] })
    expect(fired([], { ...context, parties: [{ id: 'client', residenceCountry: 'AE', incorporationCountry: 'AE' }] })).toEqual({ fired: [], gaps: [] })
  })

  it('fires the high-risk country report for a service with no payment when a party is from a listed country, and asks the officer to confirm', () => {
    const result = fired([], { ...context, parties: [{ id: 'client', residenceCountry: 'zz' }] })
    expect(result.fired.map((item) => item.triggerId)).toEqual(['hrc.high_risk_country'])
    expect(result.fired[0]?.paymentIds).toEqual([])
    expect(result.fired[0]?.gaps.map((gap) => gap.code)).toEqual(['high_risk_country_party_link_only', 'open_question_12', 'open_question_28'])
    expect(result.fired[0]?.dueOn).toBeNull()
    expect(result.fired[0]?.deadlineConfirmed).toBe(false)
  })

  it('matches a country code in any case, whatever the amount, and ignores payments on other files', () => {
    expect(fired([payment({ originCountry: ' xx ' })]).fired).toHaveLength(1)
    expect(fired([payment({ originCountry: 'XX', amountAed: 0 })]).fired).toHaveLength(1)
    expect(fired([payment({ originCountry: 'XX', amountAed: 1 })]).fired).toHaveLength(1)
    expect(fired([payment({ originCountry: 'XX', dealId: 'another-file' })]).fired).toEqual([])
    expect(fired([payment({ originCountry: 'AE' }), payment({ originCountry: undefined })]).fired).toEqual([])
  })

  it('makes one report, not two, when two payments and a party all link to listed countries', () => {
    const result = requiredReports(
      file([payment({ id: 'a', originCountry: 'XX' }), payment({ id: 'b', originCountry: 'ZZ' })]),
      [],
      pack,
      { ...context, parties: [{ id: 'client', nationalityCountry: 'XX' }] },
    )
    expect(result.reports.map((report) => report.reportType)).toEqual(['HRC'])
    expect(result.reports[0]?.triggers[0]?.paymentIds).toEqual(['a', 'b'])
    expect(result.reports[0]).toMatchObject({ dueOn: null, withoutDelay: false })
  })

  it('reports a gap, and fires nothing, when no country list or an undated one is supplied', () => {
    const none = fired([payment({ originCountry: 'XX' })], {})
    expect(none.fired).toEqual([])
    expect(none.gaps.map((gap) => gap.code)).toEqual(['high_risk_country_list_missing'])
    const undated = fired([payment({ originCountry: 'XX' })], { highRiskCountries: { ...DEMO_COUNTRY_LIST, asOf: '' } })
    expect(undated.fired).toEqual([])
    expect(undated.gaps.map((gap) => gap.code)).toEqual(['high_risk_country_list_unsourced'])
  })

  it('fires no amount-based report however much cash is paid: the sources give this sector no amount', () => {
    const result = fired([
      payment({ method: 'cash', amountAed: 54_999 }),
      payment({ method: 'cash', amountAed: 55_000 }),
      payment({ method: 'cash', amountAed: 50_000_000 }),
      payment({ method: 'virtual_asset', virtualAssetConversion: 'from_virtual_asset' }),
    ])
    expect(result.fired).toEqual([])
    for (const dealType of ['sale', 'purchase'] as const) {
      for (const tenure of ['freehold', 'leasehold', 'other', 'unknown'] as const) {
        const any = evaluateTriggers(deal({ type: dealType, tenure }), [payment({ method: 'cash', amountAed: 1_000_000 })], pack, context)
        expect(any, `${dealType} ${tenure}`).toEqual({ fired: [], gaps: [] })
      }
    }
  })

  it('raises no report from a decision with no officer, an undecided match or a false positive', () => {
    const result = requiredReports(
      file(),
      [
        { kind: 'suspicion', id: 's-1', reportType: 'SAR', officerUserId: ' ', decidedOn: '2026-12-07' },
        { kind: 'sanctions_match', id: 'm-1', partyId: 'client', decision: 'undecided' },
        { kind: 'sanctions_match', id: 'm-2', partyId: 'client', decision: 'false_positive', officerUserId: 'o', decidedOn: '2026-12-07' },
      ],
      pack,
      context,
    )
    expect(result.reports).toEqual([])
    expect(result.sanctionsActions).toEqual([])
    expect(result.gaps.map((gap) => gap.code)).toContain('decision_without_officer')
  })

  it('counts the five business days of a partial match from the suspension, across a weekend, and gives no date for a confirmed one', () => {
    const result = requiredReports(
      file([]),
      [
        { kind: 'sanctions_match', id: 'p', partyId: 'client', decision: 'partial', officerUserId: 'o', decidedOn: '2026-12-10', measureAppliedOn: '2026-12-11' },
        { kind: 'sanctions_match', id: 'c', partyId: 'client', decision: 'confirmed', officerUserId: 'o', decidedOn: '2026-12-10' },
      ],
      pack,
      context,
    )
    const report = (code: string) => result.reports.find((item) => item.reportType === code)
    // Friday 11 December 2026 plus five business days is Friday 18 December.
    expect(report('PNMR')).toMatchObject({ dueOn: '2026-12-18', withoutDelay: false })
    expect(report('CNMR')).toMatchObject({ dueOn: null, withoutDelay: true })
    expect(report('CNMR')?.triggers[0]?.otherStatedDeadlines).toHaveLength(5)
    expect(report('PNMR')?.gaps.map((gap) => gap.openQuestion)).toEqual(expect.arrayContaining([6, 27]))
  })

  it('gives one STR and one SAR when the officer records both, each without delay and with no date', () => {
    const result = requiredReports(file(), [suspicion('STR'), suspicion('SAR')], pack, context)
    expect(result.reports.map((report) => `${report.reportType} ${report.withoutDelay} ${String(report.dueOn)}`).sort()).toEqual([
      'SAR true null',
      'STR true null',
    ])
    for (const report of result.reports) expect(report.gaps.map((gap) => gap.openQuestion)).toContain(11)
  })
})

describe('ae.csp pack: limits of the engine for this sector (open question 38)', () => {
  const funded = { sourceOfFunds: { verified: true } }

  it('scores a nominee director but does not check them: the officer verifies them by hand', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', funded), person('owner'), person('nominee-director', { identityVerified: false })],
      links: [owns('owner', 'co', 100), { id: 'director-link', entityId: 'co', holderId: 'nominee-director', role: 'director', isNominee: true }],
    }
    const risk = assessRisk({ subjectType: 'party', subjectId: 'co', parties: [graph] }, pack)
    expect(risk.reasons.map((reason) => reason.factorId)).toEqual(['csp.nominee_arrangement'])
    expect(cddCompleteness(graph, pack).missing.filter((item) => item.checkId === 'nominees')).toEqual([])
    const gap = pack.gaps.find((item) => item.openQuestion === 38)
    expect(gap?.text).toContain('a nominee director raises the score but must be verified by hand')
    expect(gap?.affects).toEqual(expect.arrayContaining(['nominees', 'csp.nominee_arrangement']))
  })

  it('still shows an item for a fully verified trust until the person who controls it is recorded as holding control', () => {
    const trust: PartyNode = { ...company('trust', funded), kind: 'legal_arrangement', displayName: 'Demo Trust' }
    const parties = [trust, person('trustee'), person('settlor'), person('beneficiary')]
    const links = (trusteeControl: boolean): PartyGraph['links'] => [
      { id: 'l-1', entityId: 'trust', holderId: 'trustee', role: 'trustee', ...(trusteeControl ? { controlBasis: 'other_control' as const } : {}) },
      { id: 'l-2', entityId: 'trust', holderId: 'settlor', role: 'settlor' },
      { id: 'l-3', entityId: 'trust', holderId: 'beneficiary', role: 'beneficiary' },
    ]
    const bare = cddCompleteness({ rootId: 'trust', parties, links: links(false) }, pack)
    expect(bare.missing.map((item) => item.checkId)).toEqual(['beneficial_owners'])
    expect(bare.missing.filter((item) => item.checkId === 'arrangement_parties')).toEqual([])
    const recorded = cddCompleteness({ rootId: 'trust', parties, links: links(true) }, pack)
    expect(recorded).toMatchObject({ complete: true, missing: [] })
    const gap = pack.gaps.find((item) => item.openQuestion === 38)
    expect(gap?.text).toContain('a trust whose trustee, settlor and beneficiaries are all verified still shows an item')
    expect(gap?.affects).toContain('beneficial_owners')
  })

  it('accepts a class of beneficiaries in place of named ones, as the Executive Regulations allow', () => {
    const trust: PartyNode = { ...company('trust', funded), kind: 'legal_arrangement', displayName: 'Demo Trust', beneficiaryClassRecorded: true }
    const result = cddCompleteness(
      {
        rootId: 'trust',
        parties: [trust, person('trustee'), person('settlor')],
        links: [
          { id: 'l-1', entityId: 'trust', holderId: 'trustee', role: 'trustee', controlBasis: 'other_control' },
          { id: 'l-2', entityId: 'trust', holderId: 'settlor', role: 'settlor' },
        ],
      },
      pack,
    )
    expect(result.missing).toEqual([])
    expect(rowsById.get('ER-058')?.quote).toContain('classes of Beneficiaries')
  })

  it('asks for the source of wealth when a politically exposed person stands behind a company, and for a person of an international organisation as the Guidelines do', () => {
    const behind = (category: NonNullable<PartyNode['pep']>['category']): PartyGraph => ({
      rootId: 'co',
      parties: [company('co', funded), person('owner', { pep: { category } })],
      links: [owns('owner', 'co', 100)],
    })
    const wealth = (graph: PartyGraph): string[] => cddCompleteness(graph, pack).missing.map((item) => item.checkId)
    expect(wealth(behind('foreign'))).toEqual(['source_of_wealth'])
    expect(wealth(behind('international_organisation'))).toEqual(['source_of_wealth'])
    expect(wealth(behind('domestic'))).toEqual([])
    expect(assessRisk({ subjectType: 'party', subjectId: 'co', parties: [behind('international_organisation')] }, pack).rating).toBe('high')
    expect(assessRisk({ subjectType: 'party', subjectId: 'co', parties: [behind('domestic')] }, pack).rating).toBe('medium')
    // Stricter than the Executive Regulations for international organisations: said in the gap.
    expect(rowsById.get('ER-069')?.requirement).toContain('international organisation')
    expect(pack.gaps.find((item) => item.openQuestion === 37)?.text).toContain('international organisation')
  })
})
