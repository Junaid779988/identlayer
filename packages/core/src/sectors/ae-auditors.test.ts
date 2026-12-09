import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  AE_AUDITORS_ACTIVITY_IDS,
  AE_AUDITORS_DEFAULT_WEIGHTS,
  AE_AUDITORS_ENGAGEMENT_EXPECTATIONS,
  AE_AUDITORS_REPORTING_CARVE_OUT,
  AE_AUDITORS_RISK_METHODOLOGY_APPROVAL_SOURCE,
  AE_AUDITORS_RISK_METHODOLOGY_SECTOR_SOURCE,
  aeAuditors,
} from './ae-auditors'
import type { AeAuditorsRiskFactorId } from './ae-auditors'
import { GUIDANCE_DOCUMENTS } from './guidance-rows'
import { builtSectorPacks, SECTOR_PACKS } from './index'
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
const packFile = readFileSync(fileURLToPath(new URL('./ae-auditors.ts', import.meta.url)), 'utf8')

const pack = aeAuditors
const W = AE_AUDITORS_DEFAULT_WEIGHTS
const id = (source: RuleSource | undefined): string => (source?.kind === 'guidance' ? source.requirementId : '')
const quote = (source: RuleSource | undefined): string => (source?.kind === 'guidance' ? source.quote : '')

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

/** The statements and expectations the pack types have no place for, each with every row it cites. */
const extras: { id: string; text: string; source: RuleSource; supportingSources?: RuleSource[] }[] = [
  ...AE_AUDITORS_REPORTING_CARVE_OUT.statements,
  ...AE_AUDITORS_ENGAGEMENT_EXPECTATIONS,
]

describe('ae.auditors pack: header', () => {
  it('is built, coloured rose and supervised by the Ministry', () => {
    expect(pack.id).toBe('ae.auditors')
    expect(pack.status).toBe('built')
    expect(() => assertBuilt(pack)).not.toThrow()
    expect(SECTOR_PACKS['ae.auditors']).toBe(pack)
    expect(builtSectorPacks()).toContain(pack)
    expect(pack.jurisdiction).toBe('AE')
    expect(pack.colourToken).toBe('rose')
    expect(pack.supervisor?.shortName).toBe('MoET')
    expect(pack.supervisor?.scope).toContain('Mainland and commercial free zones only')
    expect(pack.supervisor?.source).toMatchObject({ requirementId: 'DG-001' })
    expect(quote(pack.supervisor?.source)).toContain('auditors and accountants')
    expect(pack.effectiveDate).toBe('2026-12-09')
  })

  it('has every part a built pack needs, each with a source', () => {
    expect(pack.scope.length).toBeGreaterThan(0)
    expect(pack.complianceOfficer).not.toBeNull()
    for (const kind of PARTY_KINDS) expect(pack.requiredChecks[kind].length).toBeGreaterThan(0)
    expect(pack.reportTypes.length).toBeGreaterThan(0)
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
      'iaa-supplemental',
    ])
    // The statements and expectations outside the pack types cite no further document.
    for (const item of extras) {
      for (const source of [item.source, ...(item.supportingSources ?? [])]) {
        expect(cited.has(rowsById.get(id(source))?.source ?? ''), item.id).toBe(true)
      }
    }
  })
})

describe('ae.auditors pack: sources', () => {
  it('cites a row of requirements.json, word for word, for every rule', () => {
    const found = listSourcedRules(pack).flatMap((rule) => problems(`${rule.ruleType} ${rule.id}`, rule.source))
    expect(found).toEqual([])
  })

  it('cites a row, word for word, for the exemption, the expectations and the approval of the weights', () => {
    const found = extras.flatMap((item) => [
      ...problems(item.id, item.source),
      ...(item.supportingSources ?? []).flatMap((source, index) => problems(`${item.id} supporting ${index + 1}`, source)),
    ])
    expect(found).toEqual([])
    expect(problems('approval', AE_AUDITORS_RISK_METHODOLOGY_APPROVAL_SOURCE)).toEqual([])
    expect(problems('approval, sector row', AE_AUDITORS_RISK_METHODOLOGY_SECTOR_SOURCE)).toEqual([])
  })

  it('has no unconfirmed rule', () => {
    // Pinned: adding a rule with no row behind it must be deliberate.
    const unconfirmed = listSourcedRules(pack)
      .filter((rule) => rule.source.kind === 'unconfirmed')
      .map((rule) => `${rule.ruleType} ${rule.id}`)
    expect(unconfirmed).toEqual([])
    expect(extras.filter((item) => item.source.kind !== 'guidance').map((item) => item.id)).toEqual([])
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
    for (const item of extras) {
      if (item.source.kind !== 'guidance') continue
      for (const source of item.supportingSources ?? []) {
        if (source.kind === 'guidance' && instrumentRank(source.instrument) < instrumentRank(item.source.instrument)) outranked.push(item.id)
      }
    }
    expect(outranked).toEqual([])
  })

  it('cites the law, the Executive Regulations or a cabinet resolution for the rules they state', () => {
    const byId = new Map(listSourcedRules(pack).map((rule) => [rule.id, rule.source]))
    const expected: [string, string, string][] = [
      ['scope.independent_accountants', 'executive_regulations', 'ER-018'],
      ['ae.auditors.compliance_officer', 'executive_regulations', 'ER-087'],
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
      ['ae.auditors.retention', 'executive_regulations', 'ER-100'],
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
    for (const item of extras) worded.push({ id: item.id, text: item.text, source: item.source })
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

  it('ships no web address, no em dash and no jargon label in its own copy', () => {
    expect(packFile).not.toMatch(/https?:\/\//)
    expect(packFile).not.toContain(String.fromCharCode(0x2014))
    const copy = JSON.stringify({ pack: { ...pack, sources: [] }, AE_AUDITORS_REPORTING_CARVE_OUT, AE_AUDITORS_ENGAGEMENT_EXPECTATIONS }, (key, value: unknown) =>
      key === 'quote' || key === 'document' || key === 'section' || key === 'url' ? undefined : value,
    )
    expect(copy).not.toContain(String.fromCharCode(0x2014))
    expect(copy).not.toMatch(/\b(IAA|EDD|CDD|AML|PEP|UBO|MLRO)s?\b/)
  })
})

describe('ae.auditors pack: scope by activity', () => {
  it('names the five activities of Article 3(4), in order, with no amount', () => {
    expect(pack.scope).toHaveLength(1)
    const rule = pack.scope[0]!
    expect(rule).toMatchObject({ thresholdAed: null, thresholdBasis: null })
    expect(rule.source).toMatchObject({ instrument: 'executive_regulations', requirementId: 'ER-018' })
    expect(rowsById.get('ER-018')?.section).toBe('Article (3)(4)')
    expect(rule.activities.map((activity) => activity.id)).toEqual([
      'real_estate',
      'customer_funds',
      'accounts',
      'company_contributions',
      'legal_persons_and_commercial_entities',
    ])
    expect(rule.activities.map((activity) => activity.id)).toEqual([...AE_AUDITORS_ACTIVITY_IDS])
    // The sector guidance rows stand behind it, the one on its own list of services included.
    expect(rule.supportingSources?.map(id)).toEqual(['AA-001', 'AA-002', 'AA-003', 'AA-004'])
    expect(rowsById.get('AA-004')?.quote).toContain('does not imply that all such services fall within the IAA sector')
  })

  it('takes each activity from the summary of the cited row, and adds none', () => {
    const summary = rowsById.get('ER-018')?.requirement ?? ''
    expect(summary).toContain('independent accountants')
    expect(summary).toContain('prepare, conduct or execute financial transactions')
    const listed = [
      'buying and selling real estate',
      'managing customer funds',
      'managing bank, savings or securities accounts',
      'organising contributions for companies',
      'establishing, operating or managing legal persons or arrangements, or selling or purchasing commercial entities',
    ]
    for (const item of listed) expect(summary, item).toContain(item)
    expect(pack.scope[0]?.activities).toHaveLength(listed.length)
    const texts = pack.scope[0]?.activities.map((activity) => activity.text) ?? []
    expect(texts[0]).toMatch(/real estate/)
    expect(texts[1]).toMatch(/funds owned by the customer/)
    expect(texts[2]).toMatch(/bank accounts, savings accounts or securities accounts/)
    expect(texts[3]).toMatch(/contributions/)
    expect(texts[4]).toMatch(/legal persons or legal arrangements.*commercial entities/)
    // Services the guidance lists but the article does not are not activities.
    expect(texts.join(' ')).not.toMatch(/audit|book-?keeping|tax|insolvency|forensic/i)
    expect(pack.scope[0]?.text).toMatch(/Audit, bookkeeping, tax work and advice are not named/)
  })

  it('holds no AED amount anywhere: the sources give this sector none', () => {
    for (const trigger of pack.triggers) {
      expect(['cash_total_at_least', 'payment_total_at_least']).not.toContain(trigger.condition.kind)
    }
    expect(pack.reportTypes.map((report) => report.code)).not.toContain('REAR')
    expect(pack.reportTypes.map((report) => report.code)).not.toContain('DPMSR')
    const copy = JSON.stringify(
      { pack: { ...pack, sources: [] }, AE_AUDITORS_REPORTING_CARVE_OUT, AE_AUDITORS_ENGAGEMENT_EXPECTATIONS },
      (key, value: unknown) => (key === 'quote' ? undefined : value),
    )
    expect(copy).not.toMatch(/AED\s*\d/)
    // The one amount the guidance prints is in its glossary, and the pack records it as a gap only.
    expect(rowsById.get('AA-135')?.quote).toContain('AED 55,000')
    expect(packFile).not.toContain("row('AA-135')")
    expect(pack.gaps.find((gap) => gap.openQuestion === 50)?.text).toContain('55,000 dirhams')
  })
})

describe('ae.auditors pack: the professional secrecy exemption', () => {
  const carveOut = AE_AUDITORS_REPORTING_CARVE_OUT
  const statement = (statementId: string) => carveOut.statements.find((item) => item.id === statementId)

  it('states the exemption from the law and the Executive Regulations, in their own terms', () => {
    expect(carveOut.statements.map((item) => `${item.id} ${item.kind} ${id(item.source)}`)).toEqual([
      'secrecy.exemption exemption FL-047',
      'secrecy.circumstances exemption ER-074',
      'secrecy.cannot_be_invoked_otherwise limit ER-072',
      'secrecy.sector_guidance_states_none limit AA-075',
      'secrecy.dissuading_is_not_disclosure not_disclosure ER-076',
    ])
    expect(statement('secrecy.exemption')?.source).toMatchObject({ instrument: 'law' })
    expect(quote(statement('secrecy.exemption')?.source)).toContain('independent legal auditors')
    expect(quote(statement('secrecy.exemption')?.source)).toContain('professional secrecy')
    expect(statement('secrecy.exemption')?.text).toContain('independent legal auditor')
    expect(statement('secrecy.circumstances')?.source).toMatchObject({ instrument: 'executive_regulations' })
    expect(quote(statement('secrecy.circumstances')?.source)).toContain('independent statutory auditors')
    expect(statement('secrecy.circumstances')?.text).toContain('independent statutory auditor')
    expect(statement('secrecy.circumstances')?.supportingSources?.map(id)).toEqual(['DG-303'])
    expect(quote(statement('secrecy.cannot_be_invoked_otherwise')?.source)).toContain('professional secrecy')
    expect(quote(statement('secrecy.dissuading_is_not_disclosure')?.source)).toContain('shall not constitute disclosure')
  })

  it('claims no exemption the sector guidance does not state', () => {
    const sectorRows = rows.filter((row) => row.source === 'iaa-supplemental')
    expect(sectorRows.length).toBeGreaterThan(0)
    expect(sectorRows.filter((row) => /professional secrecy|exempt from|exemption/i.test(`${row.quote} ${row.requirement}`)).map((row) => row.id)).toEqual([])
    // No row of the sources calls an accountant of this sector exempt by name.
    expect(`${rowsById.get('FL-047')?.quote} ${rowsById.get('ER-074')?.quote}`).not.toMatch(/accountant/i)
    expect(statement('secrecy.sector_guidance_states_none')?.text).toContain('states no exemption')
  })

  it('covers the suspicion reports only, names them on both triggers and is never applied by the engine', () => {
    expect(carveOut.reportTypes).toEqual(['STR', 'SAR'])
    expect(pack.triggers.filter((trigger) => trigger.openQuestions.includes(carveOut.openQuestion)).map((trigger) => trigger.id)).toEqual([...carveOut.triggerIds])
    for (const triggerId of carveOut.triggerIds) {
      const trigger = pack.triggers.find((candidate) => candidate.id === triggerId)
      expect(trigger?.raisedBy).toBe('officer_decision')
      expect(trigger?.condition).toEqual({ kind: 'officer_flagged_suspicion' })
      expect(trigger?.text).toContain('professional secrecy')
    }
    const str = pack.triggers.find((trigger) => trigger.id === 'suspicion.str')
    expect(str?.supportingSources?.map(id)).toEqual(expect.arrayContaining(['FL-047', 'ER-072', 'ER-074']))
    const sar = pack.triggers.find((trigger) => trigger.id === 'suspicion.sar')
    expect(sar?.supportingSources?.map(id)).toContain('DG-303')
    expect(openQuestionNumbers.has(carveOut.openQuestion)).toBe(true)
    expect(pack.gaps.find((gap) => gap.openQuestion === carveOut.openQuestion)?.affects).toEqual(['suspicion.str', 'suspicion.sar', 'STR', 'SAR'])
    // A recorded suspicion still produces the report: the engine drops nothing on its own.
    const decision: OfficerDecision = { kind: 'suspicion', id: 's-1', reportType: 'STR', officerUserId: 'officer-1', decidedOn: '2026-12-07' }
    const result = requiredReports({ ...deal(), payments: [payment()] }, [decision], pack, { highRiskCountries: DEMO_COUNTRY_LIST })
    expect(result.reports.map((report) => report.reportType)).toEqual(['STR'])
    // No sanctions step and no other trigger mentions it.
    const others = [...pack.sanctionsRules.map((rule) => rule.text), ...pack.triggers.filter((trigger) => !trigger.id.startsWith('suspicion.')).map((trigger) => trigger.text)]
    expect(others.join(' ')).not.toMatch(/secrecy/i)
  })
})

describe('ae.auditors pack: expectations by kind of work', () => {
  it('lists each expectation once, from a row of the sector guidance', () => {
    expect(AE_AUDITORS_ENGAGEMENT_EXPECTATIONS.map((item) => `${item.id} ${id(item.source)}`)).toEqual([
      'refuse_or_exit AA-065',
      'higher_risk_work AA-069',
      'document_authenticity AA-066',
      'scrutinise_records AA-094',
      'customer_own_checks AA-059',
      'ownership_changes AA-073',
      'transactions_against_profile AA-070',
      'fee_sources AA-071',
      'fee_payment_methods AA-072',
      'escalation_and_record AA-092',
    ])
    for (const item of AE_AUDITORS_ENGAGEMENT_EXPECTATIONS) {
      expect(rowsById.get(id(item.source))?.source, item.id).toBe('iaa-supplemental')
      expect(item.text.trim().endsWith('.'), item.id).toBe(true)
    }
  })
})

describe('ae.auditors pack: review fixes', () => {
  it('words each expectation no stronger than its row: "must", "should" or an example', () => {
    const strengths = AE_AUDITORS_ENGAGEMENT_EXPECTATIONS.map((item) => `${item.id} ${item.strength}`)
    expect(strengths).toEqual([
      'refuse_or_exit must',
      'higher_risk_work should',
      'document_authenticity should',
      'scrutinise_records should',
      'customer_own_checks should',
      'ownership_changes example',
      'transactions_against_profile should',
      'fee_sources example',
      'fee_payment_methods example',
      'escalation_and_record should',
    ])
    for (const item of AE_AUDITORS_ENGAGEMENT_EXPECTATIONS) {
      const original = rowsById.get(id(item.source))
      const words = `${original?.requirement ?? ''} ${original?.quote ?? ''}`
      if (item.strength === 'must') {
        expect(words, item.id).toMatch(/\bmust\b/)
        expect(item.text, item.id).toMatch(/\bmust\b/)
      } else {
        // Never stronger than the row: no "must" and no bare order.
        expect(item.text, item.id).not.toMatch(/\bmust\b/)
        if (item.strength === 'should') {
          expect(words, item.id).toMatch(/\bshould\b/)
          expect(item.text, item.id).toMatch(/\bshould\b/)
        } else {
          expect(item.text.startsWith('An example the guidance gives'), item.id).toBe(true)
        }
      }
    }
    // The three examples come from the list the guidance opens with "may".
    expect(AE_AUDITORS_ENGAGEMENT_EXPECTATIONS.find((item) => item.id === 'document_authenticity')?.kind).toBe('monitoring')
  })

  it('gives the timing of the identity check as the Executive Regulations do, no earlier', () => {
    expect(rowsById.get('ER-038')?.quote).toContain('before or during the establishment of a Business Relationship')
    for (const kind of PARTY_KINDS) {
      const identity = pack.requiredChecks[kind].find((check) => check.spec.kind === 'identity_verification')
      expect(identity?.text).toContain('before or while the relationship is set up')
      expect(identity?.text).not.toMatch(/before the relationship starts/)
      expect(identity?.supportingSources?.map(id)).toContain('ER-038')
    }
    const blocker = pack.proceedRules.find((rule) => rule.id === 'proceed.cdd_incomplete')
    expect(blocker?.text).toContain('before or while a relationship is set up')
    expect(blocker?.text).not.toMatch(/before the relationship starts/)
  })

  it('says the law gives the exemption, and the Guidelines only restate it', () => {
    const sar = pack.triggers.find((trigger) => trigger.id === 'suspicion.sar')
    expect(sar?.text).not.toMatch(/which the Guidelines give/)
    expect(sar?.text).toContain('which the law gives to independent legal auditors')
    expect(quote(sar?.supportingSources?.find((source) => id(source) === 'DG-303'))).toContain('under the AML/CFT/CPF Law or Executive Regulations')
    // The circumstances are given in full, as the Executive Regulations list them.
    const circumstances = AE_AUDITORS_REPORTING_CARVE_OUT.statements.find((item) => item.id === 'secrecy.circumstances')
    expect(circumstances?.text).toContain('starting or avoiding them')
    expect(circumstances?.text).toContain('before, during or after')
  })

  it('does not present the two-layer count as the guidance\'s, nor claim it can see a legitimate reason', () => {
    const factor = pack.riskFactors.find((item) => item.id === 'aa.complex_or_opaque_structure')
    expect(factor?.reason).toContain('two or more layers')
    expect(factor?.reason).not.toMatch(/no apparent legitimate reason/)
    expect(quote(factor?.source)).not.toMatch(/layer/i)
    expect(packFile).toContain('Two layers is an identlayer reading')
  })
})

describe('ae.auditors pack: engine edge cases', () => {
  const suspicionBy = (reportType: 'STR' | 'SAR'): OfficerDecision => ({
    kind: 'suspicion',
    id: `s-${reportType}`,
    reportType,
    officerUserId: 'officer-1',
    decidedOn: '2026-12-07',
  })

  it('raises no high-risk country report without a list, and says why', () => {
    const result = evaluateTriggers(deal(), [payment({ originCountry: 'XX' })], pack, {})
    expect(result.fired).toEqual([])
    expect(result.gaps.map((gap) => gap.code)).toEqual(['high_risk_country_list_missing'])
    const unsourced = evaluateTriggers(deal(), [payment({ originCountry: 'XX' })], pack, {
      highRiskCountries: { ...DEMO_COUNTRY_LIST, sourceName: ' ' },
    })
    expect(unsourced.fired).toEqual([])
    expect(unsourced.gaps.map((gap) => gap.code)).toEqual(['high_risk_country_list_unsourced'])
  })

  it('asks the officer to confirm a high-risk country report only when the link is a party alone', () => {
    const both = evaluateTriggers(deal(), [payment({ id: 'p-hr', originCountry: 'zz' })], pack, {
      ...context,
      parties: [{ id: 'client', nationalityCountry: 'XX' }],
    })
    expect(both.fired.map((item) => item.triggerId)).toEqual(['hrc.high_risk_country'])
    expect(both.fired[0]?.paymentIds).toEqual(['p-hr'])
    expect(both.fired[0]?.gaps.map((gap) => gap.code)).not.toContain('high_risk_country_party_link_only')
    const none = evaluateTriggers(deal(), [payment({ originCountry: 'QQ' })], pack, { ...context, parties: [{ id: 'client', residenceCountry: 'AE' }] })
    expect(none.fired).toEqual([])
  })

  it('keeps every report officer only, and a SAR decision gives a SAR alone, due without delay', () => {
    const hrc = requiredReports(file([payment({ originCountry: 'XX' })]), [], pack, context)
    expect(hrc.reports.map((report) => report.reportType)).toEqual(['HRC'])
    expect(hrc.officerOnly).toBe(true)
    expect(hrc.reports.every((report) => report.officerOnly)).toBe(true)
    const sar = requiredReports(file(), [suspicionBy('SAR')], pack, context)
    expect(sar.reports.map((report) => report.reportType)).toEqual(['SAR'])
    expect(sar.reports[0]).toMatchObject({ withoutDelay: true, dueOn: null })
    // A decision with no named officer raises nothing.
    const unnamed = requiredReports(file(), [{ ...suspicionBy('STR'), officerUserId: '' }], pack, context)
    expect(unnamed.reports).toEqual([])
  })

  it('counts the five business days of the partial match report over a weekend', () => {
    const friday: OfficerDecision = {
      kind: 'sanctions_match',
      id: 'm-fri',
      partyId: 'client',
      decision: 'partial',
      officerUserId: 'officer-1',
      decidedOn: '2026-12-11',
      measureAppliedOn: '2026-12-11',
    }
    const result = requiredReports(file(), [friday], pack, context)
    expect(result.reports.find((report) => report.reportType === 'PNMR')?.dueOn).toBe('2026-12-18')
  })

  it('shows nobody outside the officer view a rating raised only by a flag or a report', () => {
    const quietFile: RiskSubject = {
      subjectType: 'party',
      subjectId: 'client',
      parties: [cleanIndividual('client')],
      payments: [payment()],
      highRiskCountries: DEMO_COUNTRY_LIST,
      redFlags: [{ flagId: pack.redFlags[0]!.id, evidenceRefs: ['event:flag'] }],
      suspicionReported: { evidenceRefs: ['event:str'] },
    }
    const full = assessRisk(quietFile, pack)
    expect(full.rating).toBe('high')
    const shown = assessmentVisibleToAll(full)
    expect(shown).toMatchObject({ rating: 'low', reasons: [], floors: [] })
    const options = canProceed(
      { rating: full.rating, enhancedChecksRecorded: 0, cdd: [cddCompleteness(cleanIndividual('client'), pack)], payments: [] },
      pack,
    )
    expect(options.blockers.map((blocker) => blocker.kind)).toEqual(['high_rating_needs_enhanced_checks'])
    expect(blockersVisibleToAll(options, shown.rating)).toEqual([])
  })
})

describe('ae.auditors pack: required checks', () => {
  const kinds = (party: PartyKind): string[] => pack.requiredChecks[party].map((check) => check.spec.kind)

  it('requires the checks the sources list, by kind of customer', () => {
    expect(kinds('individual')).toEqual(['identity_verification', 'representative_verification', 'sanctions_screening', 'source_of_funds', 'source_of_wealth'])
    expect(kinds('company')).toEqual(expect.arrayContaining(['beneficial_ownership', 'senior_managing_official', 'nominee_disclosure']))
    expect(kinds('legal_arrangement')).toEqual(expect.arrayContaining(['arrangement_parties', 'beneficial_ownership', 'nominee_disclosure']))
    expect(kinds('individual')).not.toContain('nominee_disclosure')
    const screening = pack.requiredChecks.company.find((check) => check.spec.kind === 'sanctions_screening')
    expect(screening?.supportingSources?.map(id)).toEqual(['TF-016', 'TF-017', 'AA-053', 'AA-054', 'AA-057'])
    expect(rowsById.get('AA-057')?.quote).toContain('UAE and UN sanctions lists')
  })

  it('takes the 25% from the Executive Regulations, and the source of funds on every customer from the guidance', () => {
    const ownership = pack.requiredChecks.company.find((check) => check.spec.kind === 'beneficial_ownership')
    expect(ownership?.spec).toMatchObject({ thresholdPercent: 25 })
    expect(rowsById.get(id(ownership?.source))?.quote).toContain('25%')
    for (const kind of PARTY_KINDS) {
      const funds = pack.requiredChecks[kind].find((check) => check.spec.kind === 'source_of_funds')
      expect(funds?.appliesWhen).toBe('always')
      expect(funds?.source).toMatchObject({ instrument: 'guidance', requirementId: 'AA-065' })
      expect(quote(funds?.source)).toContain('source of funds/origin cannot be reasonably verified')
      const wealth = pack.requiredChecks[kind].find((check) => check.spec.kind === 'source_of_wealth')
      expect(wealth?.appliesWhen).toBe('high_risk_or_pep')
      const categories = wealth?.spec.kind === 'source_of_wealth' ? wealth.spec.pepCategories : []
      expect(categories).not.toContain('domestic')
      expect(categories).not.toContain('former')
    }
    expect(pack.gaps.find((gap) => gap.openQuestion === 49)?.affects).toContain('source_of_funds')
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

describe('ae.auditors pack: triggers', () => {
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
    for (const trigger of pack.triggers) expect(pack.reportTypes.some((report) => report.code === trigger.reportType), trigger.id).toBe(true)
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
    expect(quote(pack.triggers.find((trigger) => trigger.id === 'suspicion.str')?.deadlineSource)).toContain('without delay')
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
    // Circular 2 of 2022 names auditing and accounting firms among its addressees.
    expect(rowsById.get('TF-055')?.requirement).toContain('auditing or accounting firms')
  })
})

describe('ae.auditors pack: risk factors', () => {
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
  const CASES: Record<AeAuditorsRiskFactorId, { input: RiskSubject; evidence: string }> = {
    'aa.financial_profile_mismatch': { input: observed('financial_profile_mismatch', 'event:1'), evidence: 'event:1' },
    'aa.complex_or_opaque_structure': { input: subject({ parties: [layered] }), evidence: 'party:top' },
    'aa.nominee_arrangement': { input: subject({ parties: [withNominee] }), evidence: 'link:nominee-link' },
    'aa.control_through_third_party': { input: observed('acts_through_third_party', 'event:2'), evidence: 'event:2' },
    'aa.pep': { input: subject({ parties: [one({ pep: { category: 'foreign', evidenceRefs: ['event:pep'] } })] }), evidence: 'event:pep' },
    'aa.pep_domestic_or_former': { input: subject({ parties: [one({ pep: { category: 'former' } })] }), evidence: 'party:client' },
    'aa.adverse_information': { input: observed('adverse_media', 'event:9'), evidence: 'event:9' },
    'aa.high_risk_jurisdiction': { input: subject({ parties: [one({ nationalityCountry: 'XX' })] }), evidence: 'party:client' },
    'aa.foreign_legal_person': {
      input: subject({ parties: [{ rootId: 'co', parties: [company('co', { incorporationCountry: 'QQ' }), person('p')], links: [owns('p', 'co', 100)] }] }),
      evidence: 'party:co',
    },
    'aa.non_resident': { input: subject({ parties: [one({ residenceCountry: 'QQ' })] }), evidence: 'party:client' },
    'aa.unusual_urgency_or_fees': { input: observed('unusual_urgency_or_funding_pattern', 'event:3'), evidence: 'event:3' },
    'aa.funds_not_traceable': { input: observed('funds_not_traceable', 'event:4'), evidence: 'event:4' },
    'aa.third_party_payer': { input: subject({ payments: [payment({ id: 'tp-1', thirdPartyPayer: true })] }), evidence: 'payment:tp-1' },
    'aa.cash_payment': { input: subject({ payments: [payment({ id: 'cash-1', method: 'cash' })] }), evidence: 'payment:cash-1' },
    'aa.cash_equivalent_payment': { input: observed('paid_with_cash_equivalent', 'event:10'), evidence: 'event:10' },
    'aa.virtual_asset': { input: subject({ payments: [payment({ id: 'va-1', method: 'virtual_asset' })] }), evidence: 'payment:va-1' },
    'aa.funds_from_unconnected_country': { input: observed('funds_from_unconnected_jurisdiction', 'event:5'), evidence: 'event:5' },
    'aa.payment_high_risk_country': { input: subject({ payments: [payment({ id: 'hr-1', originCountry: 'ZZ' })] }), evidence: 'payment:hr-1' },
    'aa.non_face_to_face': { input: subject({ parties: [one({ onboardingChannel: 'non_face_to_face' })] }), evidence: 'party:client' },
    'aa.introduced_by_referral': { input: observed('introduced_by_intermediary', 'event:6'), evidence: 'event:6' },
    'aa.partial_sanctions_match': {
      input: subject({ sanctionsDecisions: [{ kind: 'sanctions_match', id: 'm-1', partyId: 'client', decision: 'undecided' }] }),
      evidence: 'match_decision:m-1',
    },
    'aa.red_flags_recorded': {
      input: subject({ redFlags: [{ flagId: aeAuditors.redFlags[0]!.id, evidenceRefs: ['event:7'] }] }),
      evidence: 'event:7',
    },
    'aa.suspicion_reported': { input: subject({ suspicionReported: { evidenceRefs: ['event:8'] } }), evidence: 'event:8' },
  }

  it('scores a clean customer at zero', () => {
    const result = assessRisk(subject(), pack)
    expect(result).toMatchObject({ score: 0, rating: 'low', reasons: [], packId: 'ae.auditors', packVersion: pack.version })
  })

  for (const factorId of Object.keys(CASES) as AeAuditorsRiskFactorId[]) {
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
      expect(factor.weight).toBe(W[factor.id as AeAuditorsRiskFactorId])
      expect(factor.weight).toBeGreaterThan(0)
    }
    // The weights are identlayer defaults: the row cited is the one that
    // makes senior management approve the method.
    expect(id(AE_AUDITORS_RISK_METHODOLOGY_APPROVAL_SOURCE)).toBe('DG-175')
    expect(quote(AE_AUDITORS_RISK_METHODOLOGY_APPROVAL_SOURCE)).toContain('formally approved by senior management')
    expect(id(AE_AUDITORS_RISK_METHODOLOGY_SECTOR_SOURCE)).toBe('AA-042')
    expect(quote(AE_AUDITORS_RISK_METHODOLOGY_SECTOR_SOURCE)).toContain('approved by senior management')
    expect(packFile).toContain('These numbers are identlayer defaults. The guidance lists risk factors and\n * gives no weights.')
    // No row of the sector guidance prints a weight or a score for a factor.
    for (const factor of pack.riskFactors) expect(quote(factor.source), factor.id).not.toMatch(/\d+\s*(points|%)/)
  })

  it('cites a row whose own words name the factor', () => {
    const words: Record<AeAuditorsRiskFactorId, RegExp> = {
      'aa.financial_profile_mismatch': /disproportionate to their circumstances/,
      'aa.complex_or_opaque_structure': /shell and\/or shelf companies/,
      'aa.nominee_arrangement': /nominees/,
      'aa.control_through_third_party': /exercising actual control/,
      'aa.pep': /PEPs/,
      'aa.pep_domestic_or_former': /Domestic PEP/,
      'aa.adverse_information': /adverse information/,
      'aa.high_risk_jurisdiction': /jurisdictions identified as higher risk/,
      'aa.foreign_legal_person': /Country of origin/,
      'aa.non_resident': /non-resident customers/,
      'aa.unusual_urgency_or_fees': /unusually high fees/,
      'aa.funds_not_traceable': /unknown sources/,
      'aa.third_party_payer': /third-party payments/,
      'aa.cash_payment': /cash or negotiable instruments/,
      'aa.cash_equivalent_payment': /postal money orders, prepaid cards/,
      'aa.virtual_asset': /virtual currencies/,
      'aa.funds_from_unconnected_country': /no apparent connection between the country and the customer/,
      'aa.payment_high_risk_country': /transactions linked to jurisdictions identified as higher risk/,
      'aa.non_face_to_face': /remote communication/,
      'aa.introduced_by_referral': /referral/,
      'aa.partial_sanctions_match': /sanction lists/,
      'aa.red_flags_recorded': /carefully assess the circumstances/,
      'aa.suspicion_reported': /High-Risk Customer/,
    }
    for (const factor of pack.riskFactors) {
      expect(quote(factor.source), factor.id).toMatch(words[factor.id as AeAuditorsRiskFactorId])
    }
  })

  it('sets a minimum rating only where a row requires enhanced checks', () => {
    const floors = pack.riskFactors.filter((factor) => factor.minimumRating).map((factor) => `${factor.id} ${id(factor.minimumRating?.source)}`)
    expect(floors).toEqual([
      'aa.pep DG-226',
      'aa.high_risk_jurisdiction ER-094',
      'aa.payment_high_risk_country DG-236',
      'aa.suspicion_reported DG-328',
    ])
    expect(assessRisk(CASES['aa.pep'].input, pack).rating).toBe('high')
    expect(assessRisk(CASES['aa.pep_domestic_or_former'].input, pack).rating).toBe('medium')
    // A foreign or non-resident customer is scored, not forced to high (open question 51).
    expect(assessRisk(CASES['aa.non_resident'].input, pack).rating).toBe('low')
    expect(assessRisk(CASES['aa.foreign_legal_person'].input, pack).rating).toBe('low')
  })

  it('covers customer, transaction, geographic and channel factors', () => {
    const categories = new Set(pack.riskFactors.map((factor) => factor.category))
    expect([...categories].sort()).toEqual(['channel', 'customer', 'geographic', 'other', 'transaction'])
  })

  it('hides from everyone but the officer the factors that show a sanctions match or a report', () => {
    expect(pack.riskFactors.filter((factor) => factor.visibility === 'officer_only').map((factor) => factor.id)).toEqual([
      'aa.partial_sanctions_match',
      'aa.red_flags_recorded',
      'aa.suspicion_reported',
    ])
    const hidden = assessmentVisibleToAll(assessRisk(CASES['aa.red_flags_recorded'].input, pack))
    expect(hidden).toMatchObject({ score: 0, rating: 'low', reasons: [], floors: [] })
    const shown = assessmentVisibleToAll(assessRisk(CASES['aa.suspicion_reported'].input, pack))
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
    const words = /sanction|\bmatch|FIU|\breport|suspic|freez|goAML|red flag/i
    for (const factor of pack.riskFactors) {
      if (factor.visibility !== 'all') continue
      expect(factor.reason, factor.id).not.toMatch(words)
      if (factor.minimumRating) expect(factor.minimumRating.text, factor.id).not.toMatch(words)
      // The row shown with the reason must not speak of a report either.
      expect(quote(factor.source), factor.id).not.toMatch(/FIU|STR|SAR|goAML/)
    }
    for (const rule of pack.proceedRules) {
      if (rule.visibility === 'all') expect(quote(rule.source), rule.id).not.toMatch(/FIU|Suspicious|STR|SAR|goAML/)
    }
  })

  it('reports a gap, and skips the country factors, when no country list is supplied', () => {
    const result = assessRisk(subject({ highRiskCountries: undefined, parties: [one({ nationalityCountry: 'XX' })] }), pack)
    expect(result.reasons).toEqual([])
    expect(result.gaps.length).toBe(1)
  })
})

describe('ae.auditors pack: red flags', () => {
  const listRows = rows.filter((row) => row.source === 'str-sar-guidance' && row.section.startsWith('9.4'))

  it('cites every row of the list for accountants and auditors in the STR/SAR guidance, and no other', () => {
    expect(listRows).toHaveLength(78)
    for (const row of listRows) expect(row.requirement.startsWith('Red flag (IAAs)'), row.id).toBe(true)
    const cited = pack.redFlags.map((flag) => id(flag.source))
    expect([...new Set(cited)]).toEqual(listRows.map((row) => row.id))
  })

  it('has 82 flags with their own ids: one per row, except the row that holds five', () => {
    expect(pack.redFlags).toHaveLength(82)
    expect(new Set(pack.redFlags.map((flag) => flag.id)).size).toBe(82)
    const perRow = new Map<string, number>()
    for (const flag of pack.redFlags) perRow.set(id(flag.source), (perRow.get(id(flag.source)) ?? 0) + 1)
    expect([...perRow].filter(([, count]) => count > 1)).toEqual([['SR-332', 5]])
    expect(rowsById.get('SR-332')?.requirement.split(' | ')).toHaveLength(5)
  })

  it('files each flag under the section its row comes from', () => {
    for (const flag of pack.redFlags) {
      const section = flag.source.kind === 'guidance' ? flag.source.section : ''
      if (section.startsWith('9.4.3 Transaction Behaviour')) expect(flag.category, flag.id).toBe('transaction_behaviour')
      else expect(flag.category, flag.id).toBe('customer_behaviour')
      expect(flag.text.trim().endsWith('.'), flag.id).toBe(true)
      expect(flag.text, flag.id).not.toMatch(/\b(IAA|EDD|CDD|AML|PEP|UBO)s?\b/)
    }
    expect([...new Set(pack.redFlags.map((flag) => flag.group))]).toHaveLength(12)
  })

  it('matches the list of section 6 of the sector guidance, which the grouped AA rows hold', () => {
    // The sector guidance prints the same list. Its rows group several flags,
    // so the quote of each grouped row must be one of the flags cited here.
    const sectorRows = rows.filter((row) => row.source === 'iaa-supplemental' && /^6\.1\.[123]/.test(row.section))
    expect(sectorRows.length).toBeGreaterThan(20)
    const flagQuotes = pack.redFlags.map((flag) => quote(flag.source))
    const requirements = listRows.map((row) => row.requirement)
    const unmatched = sectorRows.filter(
      (row) => !flagQuotes.some((text) => text.includes(row.quote)) && !requirements.some((text) => text.includes(row.quote)),
    )
    expect(unmatched.map((row) => row.id)).toEqual([])
  })
})

describe('ae.auditors pack: the engine runs against it', () => {
  it('finds nothing missing for a fully checked individual', () => {
    const result = cddCompleteness(cleanIndividual('client'), pack)
    expect(result).toMatchObject({ complete: true, missing: [], ownership: null })
  })

  it('asks for the source of funds of every customer', () => {
    const result = cddCompleteness({ rootId: 'client', parties: [person('client')], links: [] }, pack)
    expect(result.complete).toBe(false)
    expect(result.missing.map((item) => item.checkId)).toEqual(['source_of_funds'])
    expect(id(result.missing[0]?.source)).toBe('AA-065')
  })

  it('traces the owners of a company and asks for the ones not verified', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { sourceOfFunds: { verified: true } }), person('owner', { identityVerified: false })],
      links: [owns('owner', 'co', 60)],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.complete).toBe(false)
    const items = result.missing.filter((item) => item.checkId === 'beneficial_owners')
    expect(items.length).toBeGreaterThan(0)
    expect(items.map((item) => id(item.source))).toEqual(items.map(() => 'ER-055'))
    expect(result.ownership?.beneficialOwners.map((owner) => owner.partyId)).toEqual(['owner'])
  })

  it('asks for the owner behind a nominee, and is satisfied once both are verified', () => {
    const open: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { sourceOfFunds: { verified: true } }), person('nom')],
      links: [owns('nom', 'co', 100, { isNominee: true })],
    }
    const items = cddCompleteness(open, pack).missing.filter((item) => item.checkId === 'nominees')
    expect(items.length).toBeGreaterThan(0)
    expect(items.map((item) => id(item.source))).toEqual(items.map(() => 'DG-199'))
    const closed: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { sourceOfFunds: { verified: true } }), person('nom'), person('real')],
      links: [owns('nom', 'co', 100, { isNominee: true, nomineeForId: 'real' })],
    }
    expect(cddCompleteness(closed, pack).missing.filter((item) => item.checkId === 'nominees')).toEqual([])
    expect(traceOwnership(closed, 25).nominees).toHaveLength(1)
  })

  it('asks for the settlor and the beneficiaries of a trust', () => {
    const trust: PartyNode = { ...company('trust'), kind: 'legal_arrangement', displayName: 'Demo Trust', sourceOfFunds: { verified: true } }
    const bare: PartyGraph = {
      rootId: 'trust',
      parties: [trust, person('trustee')],
      links: [{ id: 'l-trustee', entityId: 'trust', holderId: 'trustee', role: 'trustee' }],
    }
    const items = cddCompleteness(bare, pack).missing.filter((item) => item.checkId === 'arrangement_parties')
    expect(items.map((item) => id(item.source))).toEqual(items.map(() => 'ER-058'))
    const text = items.map((item) => item.text).join(' ')
    expect(text).toMatch(/settlor/)
    expect(text).toMatch(/beneficiaries/)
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
    expect(pack.retention?.supportingSources?.map(id)).toEqual(['DG-343', 'AA-027', 'AA-026'])
    expect(rowsById.get('AA-027')?.quote).toContain('five (5) years')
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

describe('ae.auditors pack: gaps', () => {
  it('pins the list of gaps, so none is added or dropped silently', () => {
    // 47 to 51 were opened with this pack on 9 December 2026. The others are
    // the questions of the real estate pack that also qualify these rules.
    expect(pack.gaps.map((gap) => gap.openQuestion)).toEqual([6, 7, 9, 10, 11, 12, 13, 14, 27, 28, 29, 30, 31, 32, 34, 35, 47, 48, 49, 50, 51])
    for (const gap of pack.gaps) {
      expect(openQuestionNumbers.has(gap.openQuestion), `question ${gap.openQuestion}`).toBe(true)
      expect(gap.text.trim()).not.toBe('')
    }
  })

  it('wrote the five new questions into docs/OPEN_QUESTIONS.md', () => {
    const line = (number: number): string => new RegExp(`^\\| ${number} \\|.*$`, 'm').exec(openQuestions)?.[0] ?? ''
    expect(line(47)).toContain('which engagements fall under the rules')
    expect(line(48)).toContain('professional secrecy exemption')
    expect(line(49)).toContain('source of funds')
    expect(line(50)).toContain('AED 55,000 threshold for covered transactions')
    expect(line(51)).toContain('enhanced checks')
    for (const number of [47, 48, 49, 50, 51]) expect(line(number)).toContain('Accountants and auditors')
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
