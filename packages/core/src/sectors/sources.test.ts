import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  AE_HIGH_RISK_COUNTRIES,
  AE_HIGH_RISK_COUNTRIES_CIRCULAR,
  AE_REAL_ESTATE_DEFAULT_WEIGHTS,
  aeAuditors,
  aeCsp,
  aeDpms,
  aeHighRiskCountryList,
  aeRealEstate,
  builtSectorPacks,
  getSectorPack,
  GUIDANCE_DOCUMENTS,
  GUIDANCE_ROWS,
  instrumentRank,
  listSourcedRules,
  PARTY_KINDS,
  RISK_METHODOLOGY_APPROVAL_SOURCE,
  SECTOR_PACK_IDS,
  SECTOR_PACKS,
} from './index'
import type { GuidanceRow, RuleSource, SectorPack } from './index'
import { AE_AUDITORS_ROWS } from './rows/ae-auditors.rows'
import { AE_CSP_ROWS } from './rows/ae-csp.rows'
import { AE_DPMS_ROWS } from './rows/ae-dpms.rows'
import { checkCountryList } from '../engine/countries'

interface RequirementRow {
  id: string
  source: string
  instrument: string
  section: string
  page: number
  quote: string
}

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const rows = JSON.parse(readFileSync(`${root}docs/regulatory/requirements.json`, 'utf8')) as RequirementRow[]
const rowsById = new Map(rows.map((row) => [row.id, row]))
const regulatoryMap = readFileSync(`${root}docs/REGULATORY_MAP.md`, 'utf8')
const openQuestions = readFileSync(`${root}docs/OPEN_QUESTIONS.md`, 'utf8')
const openQuestionNumbers = new Set([...openQuestions.matchAll(/^\| (\d+) \|/gm)].map((match) => Number(match[1])))

const allPacks: SectorPack[] = SECTOR_PACK_IDS.map((id) => SECTOR_PACKS[id])

const rowTables: [string, Record<string, GuidanceRow>][] = [
  ['guidance-rows.ts', GUIDANCE_ROWS],
  ['rows/ae-dpms.rows.ts', AE_DPMS_ROWS],
  ['rows/ae-csp.rows.ts', AE_CSP_ROWS],
  ['rows/ae-auditors.rows.ts', AE_AUDITORS_ROWS],
]

describe('guidance rows', () => {
  for (const [name, table] of rowTables) {
    it(`${name} matches docs/regulatory/requirements.json word for word`, () => {
      expect(Object.keys(table).length).toBeGreaterThan(0)
      for (const [key, row] of Object.entries(table)) {
        const original = rowsById.get(key)
        expect(original, `${key} is not in requirements.json`).toBeDefined()
        expect(row.id).toBe(key)
        expect(row.source).toBe(original?.source)
        expect(row.section).toBe(original?.section)
        expect(row.page).toBe(original?.page)
        expect(row.quote).toBe(original?.quote)
      }
    })
  }

  it('give every document the instrument its rows carry in requirements.json', () => {
    for (const document of Object.values(GUIDANCE_DOCUMENTS)) {
      expect(document.instrument, document.id).toBeDefined()
      const instruments = new Set(rows.filter((row) => row.source === document.id).map((row) => row.instrument))
      expect([...instruments], document.id).toEqual([document.instrument])
    }
  })

  it('use the document addresses from the regulatory map', () => {
    for (const document of Object.values(GUIDANCE_DOCUMENTS)) {
      expect(regulatoryMap).toContain(`[${document.title}](${document.url})`)
      expect(regulatoryMap).toContain(document.sha256)
    }
  })
})

/** Every problem with the sources of a pack's rules. Empty when all is well. */
function sourceProblems(pack: SectorPack): string[] {
  const problems: string[] = []
  for (const rule of listSourcedRules(pack)) {
    const label = `${pack.id} ${rule.ruleType} ${rule.id}`
    const source = rule.source as RuleSource | undefined
    if (!source) {
      problems.push(`${label}: no source`)
    } else if (source.kind === 'guidance') {
      const original = rowsById.get(source.requirementId)
      const document = Object.values(GUIDANCE_DOCUMENTS).find((candidate) => candidate.id === original?.source)
      if (!original) problems.push(`${label}: ${source.requirementId} is not in requirements.json`)
      else {
        if (source.instrument !== original.instrument) problems.push(`${label}: instrument differs from ${source.requirementId}`)
        if (source.quote !== original.quote) problems.push(`${label}: quote differs from ${source.requirementId}`)
        if (source.quote.trim() === '') problems.push(`${label}: empty quote`)
        if (source.section !== original.section) problems.push(`${label}: section differs from ${source.requirementId}`)
        if (source.page !== original.page) problems.push(`${label}: page differs from ${source.requirementId}`)
        if (!document) problems.push(`${label}: unknown document ${original.source}`)
        else if (source.url !== document.url || source.document !== document.title) problems.push(`${label}: wrong document`)
      }
    } else if (source.kind === 'unconfirmed') {
      if (!openQuestionNumbers.has(source.openQuestion)) problems.push(`${label}: open question ${source.openQuestion} does not exist`)
      if (source.note.trim() === '') problems.push(`${label}: no note`)
    } else {
      problems.push(`${label}: unknown source kind`)
    }
  }
  return problems
}

describe('every rule cites its source', () => {
  for (const pack of allPacks) {
    it(`${pack.id}: each rule has a complete source that matches requirements.json`, () => {
      expect(sourceProblems(pack)).toEqual([])
    })
  }

  it('ae.real_estate: triggers, risk factors, red flags, required checks and retention are all covered', () => {
    const rules = listSourcedRules(aeRealEstate)
    const count = (type: string): number => rules.filter((rule) => rule.ruleType === type).length
    expect(count('trigger')).toBe(aeRealEstate.triggers.length)
    expect(count('risk_factor')).toBe(aeRealEstate.riskFactors.length)
    expect(count('red_flag')).toBe(aeRealEstate.redFlags.length)
    expect(count('required_check')).toBe(PARTY_KINDS.reduce((sum, kind) => sum + aeRealEstate.requiredChecks[kind].length, 0))
    expect(count('retention')).toBe(1)
    expect(count('trigger')).toBeGreaterThan(0)
    expect(count('required_check')).toBeGreaterThan(0)
  })

  it('fails when a rule has no source, an altered quote, a wrong id or a made-up open question', () => {
    const flag = aeRealEstate.redFlags[0]!
    const trigger = aeRealEstate.triggers[0]!
    const factor = aeRealEstate.riskFactors[0]!
    const check = aeRealEstate.requiredChecks.individual[0]!
    const good = flag.source
    if (good.kind !== 'guidance') throw new Error('expected a guidance source')
    const cases: [string, SectorPack][] = [
      ['no source', { ...aeRealEstate, redFlags: [{ ...flag, source: undefined as never }] }],
      ['quote differs', { ...aeRealEstate, triggers: [{ ...trigger, source: { ...good, quote: `${good.quote} ` } }] }],
      ['not in requirements.json', { ...aeRealEstate, riskFactors: [{ ...factor, source: { ...good, requirementId: 'RE-999' } }] }],
      ['page differs', { ...aeRealEstate, retention: { ...aeRealEstate.retention!, source: { ...good, page: good.page + 1 } } }],
      [
        'open question 999 does not exist',
        {
          ...aeRealEstate,
          requiredChecks: {
            ...aeRealEstate.requiredChecks,
            individual: [{ ...check, source: { kind: 'unconfirmed', openQuestion: 999, note: 'x' } }],
          },
        },
      ],
    ]
    for (const [expected, pack] of cases) {
      const problems = sourceProblems(pack)
      expect(problems.length, expected).toBeGreaterThan(0)
      expect(problems.join('\n')).toContain(expected)
    }
  })
})

describe('unconfirmed rules', () => {
  it('are exactly this list, so adding one is deliberate', () => {
    const unconfirmed = allPacks.flatMap((pack) =>
      listSourcedRules(pack)
        .filter((rule) => rule.source.kind === 'unconfirmed')
        .map((rule) => `${pack.id} ${rule.ruleType} ${rule.id} q${rule.source.kind === 'unconfirmed' ? rule.source.openQuestion : ''}`),
    )
    // Emptied on 9 December 2026. The two sanctions report triggers were
    // unconfirmed until Cabinet Resolution 74 of 2020, Circulars 5 of 2021,
    // 2 of 2022 and 7 of 2025 and the STR/SAR guidance were read.
    expect(unconfirmed).toEqual([])
  })
})

describe('the strongest source comes first', () => {
  // A rule cites the law, the Executive Regulations, a cabinet resolution or
  // a circular as its source wherever one states the rule. A guidance row is
  // the main source over a stronger row only where listed here, with a reason.
  const exceptions = new Map<string, string>([
    // Circular 5 of 2022 covers funds converted from a virtual asset. The
    // guidance says "from or to", and the pack keeps both directions.
    ['rear.virtual_asset_conversion', 'RE-114 over CR-009'],
    // The freeze rule is Cabinet Resolution 74 of 2020. The law row behind it
    // only says to carry out sanctions instructions forthwith.
    ['tfs.freeze_without_delay', 'TF-018 over FL-057'],
    // The 25% rule is in the Executive Regulations. The law row is the
    // definition of a beneficial owner, which gives no percentage.
    ['company:beneficial_owners', 'ER-055 over FL-003'],
    ['legal_arrangement:beneficial_owners', 'ER-055 over FL-003'],
    // The five years and their start points are in the Executive
    // Regulations. The law row is the bare duty to keep records.
    ['ae.real_estate.retention', 'ER-100 over FL-058'],
    // The report of a possible match is a circular rule. The other circular
    // rows restate it.
  ])

  it('no supporting source outranks the source of its rule, except the pinned cases', () => {
    const found: string[] = []
    for (const pack of allPacks) {
      const rules = listSourcedRules(pack)
      const primary = new Map(rules.filter((rule) => rule.supports === undefined).map((rule) => [rule.id, rule.source]))
      for (const rule of rules) {
        if (rule.supports === undefined) continue
        const main = primary.get(rule.supports)
        if (!main || main.kind !== 'guidance' || rule.source.kind !== 'guidance') continue
        if (instrumentRank(rule.source.instrument) < instrumentRank(main.instrument)) {
          found.push(`${rule.supports}: ${main.requirementId} over ${rule.source.requirementId}`)
        }
      }
    }
    expect(found.sort()).toEqual([...exceptions].map(([id, reason]) => `${id}: ${reason}`).sort())
  })

  it('cites the law, the Executive Regulations or a cabinet resolution for the rules they state', () => {
    const byId = new Map(listSourcedRules(aeRealEstate).map((rule) => [rule.id, rule.source]))
    const expected: [string, string, string][] = [
      ['scope.real_estate_brokers', 'executive_regulations', 'ER-015'],
      ['ae.real_estate.compliance_officer', 'executive_regulations', 'ER-087'],
      ['individual:identity', 'law', 'FL-051'],
      ['individual:representatives', 'executive_regulations', 'ER-051'],
      ['individual:screening', 'cabinet_resolution', 'TF-015'],
      ['company:beneficial_owners', 'executive_regulations', 'ER-055'],
      ['company:senior_managing_official', 'executive_regulations', 'ER-057'],
      ['legal_arrangement:arrangement_parties', 'executive_regulations', 'ER-058'],
      ['individual:source_of_wealth', 'executive_regulations', 'ER-067'],
      ['STR', 'law', 'FL-044'],
      ['suspicion.str', 'law', 'FL-044'],
      ['REAR', 'circular', 'CR-010'],
      ['rear.cash', 'circular', 'CR-004'],
      ['rear.virtual_asset_payment', 'circular', 'CR-008'],
      ['tfs.confirmed_match_report', 'cabinet_resolution', 'TF-021'],
      ['tfs.partial_match_report', 'circular', 'TF-048'],
      ['tfs.freeze_without_delay', 'cabinet_resolution', 'TF-018'],
      ['tfs.do_not_proceed', 'cabinet_resolution', 'TF-012'],
      ['proceed.cdd_incomplete', 'executive_regulations', 'ER-038'],
      ['proceed.anonymity_enhanced_payment', 'law', 'FL-082'],
      ['ae.real_estate.retention', 'executive_regulations', 'ER-100'],
    ]
    for (const [id, instrument, requirementId] of expected) {
      expect(byId.get(id), id).toMatchObject({ kind: 'guidance', instrument, requirementId })
    }
  })
})

describe('ae.real_estate pack', () => {
  it('has the header the brief asks for', () => {
    expect(aeRealEstate.id).toBe('ae.real_estate')
    expect(aeRealEstate.status).toBe('built')
    expect(aeRealEstate.jurisdiction).toBe('AE')
    expect(aeRealEstate.supervisor?.shortName).toBe('MoET')
    expect(aeRealEstate.supervisor?.scope).toContain('Mainland and commercial free zones only')
    expect(aeRealEstate.colourToken).toBe('lagoon')
    expect(aeRealEstate.sources.map((source) => source.id)).toEqual([
      'decree-law-10-2025',
      'cabinet-resolution-134-2025',
      'cabinet-resolution-74-2020',
      'circular-05-2021',
      'circular-02-2022',
      'circular-07-2025',
      'circular-05-2022',
      'dnfbp-guidelines',
      'goaml-registration',
      'str-sar-guidance',
      're-supplemental',
    ])
  })

  it('lists as a source every document a rule cites, and no other', () => {
    const cited = new Set<string>()
    for (const rule of listSourcedRules(aeRealEstate)) {
      if (rule.source.kind === 'guidance') cited.add(rowsById.get(rule.source.requirementId)?.source ?? '')
    }
    expect([...cited].sort()).toEqual(aeRealEstate.sources.map((source) => source.id).sort())
  })

  it('says when a broker falls under the rules, from the Executive Regulations', () => {
    expect(aeRealEstate.scope).toHaveLength(1)
    expect(aeRealEstate.scope[0]).toMatchObject({ thresholdAed: null, thresholdBasis: null })
    expect(aeRealEstate.scope[0]?.source).toMatchObject({ requirementId: 'ER-015' })
  })

  it('does not say the approval of the compliance officer is written on the strength of the Executive Regulations', () => {
    expect(aeRealEstate.complianceOfficer).toMatchObject({
      level: 'management',
      supervisorApproval: 'prior',
      approvalInWritingPerPrimarySource: false,
    })
    const sources = aeRealEstate.complianceOfficer?.supportingSources ?? []
    expect(sources.map((source) => (source.kind === 'guidance' ? source.requirementId : ''))).toEqual(['ER-093', 'DG-083'])
  })

  it('files the REAR on goAML and lists the documents of Circular 5 of 2022 by party type', () => {
    const rear = aeRealEstate.reportTypes.find((report) => report.code === 'REAR')
    expect(rear?.platform).toMatchObject({ name: 'goAML', source: { requirementId: 'CR-010' } })
    const documents = rear?.requiredDocuments ?? []
    const of = (kind: string): string[] => documents.filter((document) => document.appliesTo === kind).map((document) => document.id)
    expect(of('individual')).toEqual(['individual.id_document'])
    expect(of('company')).toEqual([
      'company.trade_licence',
      'company.articles_of_association',
      'company.register_of_beneficial_owners',
      'company.beneficial_owner_ids',
      'company.shareholder_ids',
    ])
    expect(of('transaction')).toEqual(['transaction.records'])
    // The circular lists nothing for a trust or other arrangement.
    expect(of('legal_arrangement')).toEqual([])
    for (const document of documents) {
      expect(document.source).toMatchObject({ kind: 'guidance', instrument: 'circular' })
      expect(document.source.kind === 'guidance' ? rowsById.get(document.source.requirementId)?.source : '').toBe('circular-05-2022')
    }
  })

  it('names the two sanctions reports, their former name and who receives them', () => {
    const cnmr = aeRealEstate.reportTypes.find((report) => report.code === 'CNMR')
    const pnmr = aeRealEstate.reportTypes.find((report) => report.code === 'PNMR')
    expect(cnmr?.name).toBe('Confirmed Name Match Report')
    expect(pnmr?.name).toBe('Partial Name Match Report')
    expect(cnmr?.formerNames?.map((former) => former.name)).toEqual(['Funds Freeze Report (FFR)'])
    for (const report of [cnmr, pnmr]) {
      expect(report?.platform?.name).toBe('goAML')
      expect(report?.recipients?.map((recipient) => recipient.id)).toEqual(['executive_office', 'ministry'])
    }
  })

  it('gives the sanctions steps in the order the sources give them', () => {
    const steps = (decision: string): string[] =>
      aeRealEstate.sanctionsRules.filter((rule) => rule.onDecision === decision).map((rule) => `${rule.action} ${rule.source.kind === 'guidance' ? rule.source.requirementId : ''}`)
    expect(steps('confirmed')).toEqual([
      'freeze_without_delay TF-018',
      'do_not_proceed TF-012',
      'keep_in_place_until_instructed TF-045',
      'notify_by_email TF-046',
      'do_not_tell_anyone TF-027',
    ])
    expect(steps('partial')).toEqual([
      'suspend_without_delay TF-047',
      'keep_in_place_until_instructed TF-050',
      'notify_by_email TF-051',
      'do_not_tell_anyone TF-027',
    ])
    // A partial match is suspended, never frozen, until the Executive Office says so.
    expect(steps('partial').join(' ')).not.toContain('freeze')
    const freeze = aeRealEstate.sanctionsRules.find((rule) => rule.id === 'tfs.freeze_without_delay')
    expect(freeze?.withinHours).toBe(24)
    expect(freeze?.supportingSources?.some((source) => source.kind === 'guidance' && source.requirementId === 'TF-001')).toBe(true)
  })

  it('holds the stated deadlines of the sanctions reports, and every other period the sources give', () => {
    const confirmed = aeRealEstate.triggers.find((trigger) => trigger.id === 'tfs.confirmed_match_report')
    expect(confirmed?.deadline).toEqual({ kind: 'without_delay' })
    expect(confirmed?.deadlineSource).toMatchObject({ requirementId: 'TF-020' })
    expect(confirmed?.deadlineSource?.kind === 'guidance' ? confirmed.deadlineSource.quote : '').toContain('Immediately report')
    expect(confirmed?.otherStatedDeadlines).toHaveLength(5)
    const partial = aeRealEstate.triggers.find((trigger) => trigger.id === 'tfs.partial_match_report')
    expect(partial?.deadline).toEqual({ kind: 'business_days', days: 5, from: 'suspension_or_rejection' })
    expect(partial?.otherStatedDeadlines?.map((other) => (other.source.kind === 'guidance' ? other.source.requirementId : ''))).toEqual(['TF-061', 'TF-021'])
  })

  it('pins the list of gaps, so none is added or dropped silently', () => {
    // Changed on 9 December 2026. Gone: 2 (the REAR circular was read), 5 (the
    // five business days are sourced) and 17 (the law and the Executive
    // Regulations were read). New: 29 to 35, each a disagreement between
    // sources or a document still unread.
    expect(aeRealEstate.gaps.map((gap) => gap.openQuestion)).toEqual([
      3, 4, 6, 7, 9, 10, 11, 12, 13, 14, 15, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35,
    ])
    const text = (number: number): string => new RegExp(`^\\| ${number} \\|.*$`, 'm').exec(openQuestions)?.[0] ?? ''
    for (const number of [2, 5, 17]) expect(text(number), `question ${number}`).toContain('Resolved on 8 December 2026')
    for (const gap of aeRealEstate.gaps) expect(openQuestionNumbers.has(gap.openQuestion)).toBe(true)
  })

  it('has the three REAR triggers, with no deadline and a gap for it', () => {
    const rear = aeRealEstate.triggers.filter((trigger) => trigger.reportType === 'REAR')
    expect(rear.map((trigger) => trigger.id)).toEqual(['rear.cash', 'rear.virtual_asset_payment', 'rear.virtual_asset_conversion'])
    for (const trigger of rear) {
      expect(trigger.deadline).toBeNull()
      expect(trigger.openQuestions).toContain(4)
    }
    const cash = rear[0]!
    expect(cash.condition).toMatchObject({ kind: 'cash_total_at_least', thresholdAed: 55000 })
    const conversion = rear[2]!
    expect(conversion.condition).toMatchObject({ directions: ['from_virtual_asset', 'to_virtual_asset'] })
  })

  it('never lets the engine raise a suspicion or sanctions report', () => {
    for (const trigger of aeRealEstate.triggers) {
      if (['STR', 'SAR', 'CNMR', 'PNMR'].includes(trigger.reportType)) expect(trigger.raisedBy).toBe('officer_decision')
    }
    const suspicion = aeRealEstate.triggers.filter((trigger) => trigger.reportType === 'STR' || trigger.reportType === 'SAR')
    expect(suspicion).toHaveLength(2)
    for (const trigger of suspicion) expect(trigger.deadline).toEqual({ kind: 'without_delay' })
  })

  it('has every report type, with no invented fields', () => {
    expect(aeRealEstate.reportTypes.map((report) => report.code)).toEqual([
      'REAR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR', 'AIF', 'AIFT', 'RFI', 'RFIT',
    ])
    for (const report of aeRealEstate.reportTypes) expect(report.fields).toBeNull()
    for (const code of ['HRC', 'HRCA']) {
      expect(aeRealEstate.reportTypes.find((report) => report.code === code)?.holdAfterReporting?.workingDays).toBe(3)
    }
  })

  it('lists all the red flags of section 6 of the real estate guidance', () => {
    expect(aeRealEstate.redFlags).toHaveLength(73)
    const perRow = new Map<string, number>()
    for (const flag of aeRealEstate.redFlags) {
      expect(flag.source.kind).toBe('guidance')
      if (flag.source.kind === 'guidance') {
        expect(flag.source.section.startsWith('6.')).toBe(true)
        perRow.set(flag.source.requirementId, (perRow.get(flag.source.requirementId) ?? 0) + 1)
      }
    }
    // Each row of the map states how many flags its sub-heading holds.
    for (const [requirementId, count] of perRow) {
      const requirement = (rowsById.get(requirementId) as RequirementRow & { requirement: string }).requirement
      const stated = /\((\d+)\):/.exec(requirement)
      expect(stated, `${requirementId} states no count`).not.toBeNull()
      expect(count, `${requirementId}`).toBe(Number(stated?.[1]))
    }
    expect(new Set(aeRealEstate.redFlags.map((flag) => flag.id)).size).toBe(73)
  })

  it('has the three minimum risk factors of section 4.1', () => {
    const ids = aeRealEstate.riskFactors
      .filter((factor) => factor.source.kind === 'guidance' && ['RE-056', 'RE-057', 'RE-058'].includes(factor.source.requirementId))
      .map((factor) => factor.id)
    expect(ids).toEqual(['re.financial_profile_mismatch', 're.complex_or_offshore_structure', 're.pep', 're.high_risk_jurisdiction'])
  })

  it('covers customer, transaction, geographic and channel factors, and section 8.3.1.3 of the Guidelines', () => {
    const categories = new Set(aeRealEstate.riskFactors.map((factor) => factor.category))
    for (const category of ['customer', 'transaction', 'geographic', 'channel']) expect(categories.has(category as never)).toBe(true)
    const sections = aeRealEstate.riskFactors.map((factor) => (factor.source.kind === 'guidance' ? factor.source.section : ''))
    expect(sections.some((section) => section.startsWith('8.3.1.3'))).toBe(true)
  })

  it('takes every weight from the named defaults, and cites the approval rule', () => {
    expect(aeRealEstate.riskFactors.map((factor) => factor.id).sort()).toEqual(Object.keys(AE_REAL_ESTATE_DEFAULT_WEIGHTS).sort())
    for (const factor of aeRealEstate.riskFactors) {
      expect(factor.weight).toBe(AE_REAL_ESTATE_DEFAULT_WEIGHTS[factor.id as keyof typeof AE_REAL_ESTATE_DEFAULT_WEIGHTS])
      expect(factor.weight).toBeGreaterThan(0)
    }
    expect(RISK_METHODOLOGY_APPROVAL_SOURCE.kind).toBe('guidance')
    if (RISK_METHODOLOGY_APPROVAL_SOURCE.kind === 'guidance') {
      expect(RISK_METHODOLOGY_APPROVAL_SOURCE.quote).toContain('formally approved by senior management')
    }
  })

  it('keeps records five years from the latest of six events', () => {
    expect(aeRealEstate.retention).toMatchObject({ years: 5, from: 'latest_of' })
    // Five in the first version, from the Guidelines. Article 25(2) of the
    // Executive Regulations adds the completion of an investigation (ER-100).
    expect(aeRealEstate.retention?.events.map((event) => event.kind)).toEqual([
      'relationship_ended',
      'occasional_transaction_completed',
      'inspection_completed',
      'investigation_completed',
      'final_judgment',
      'entity_dissolved',
    ])
    // Dissolution is a start point only in the Guidelines, so it cites them.
    const dissolved = aeRealEstate.retention?.events.find((event) => event.kind === 'entity_dissolved')
    expect(dissolved?.source).toMatchObject({ requirementId: 'DG-343' })
  })

  it('requires the checks the guidance lists', () => {
    const kinds = (party: 'individual' | 'company' | 'legal_arrangement'): string[] =>
      aeRealEstate.requiredChecks[party].map((check) => check.spec.kind)
    expect(kinds('individual')).toEqual(
      expect.arrayContaining(['identity_verification', 'sanctions_screening', 'source_of_funds', 'source_of_wealth']),
    )
    expect(kinds('company')).toEqual(
      expect.arrayContaining(['beneficial_ownership', 'senior_managing_official', 'nominee_disclosure']),
    )
    expect(kinds('legal_arrangement')).toEqual(expect.arrayContaining(['arrangement_parties', 'beneficial_ownership']))
    const ownership = aeRealEstate.requiredChecks.company.find((check) => check.spec.kind === 'beneficial_ownership')
    expect(ownership?.spec).toMatchObject({ thresholdPercent: 25 })
    const wealth = aeRealEstate.requiredChecks.individual.find((check) => check.spec.kind === 'source_of_wealth')
    expect(wealth?.appliesWhen).toBe('high_risk_or_pep')
    const funds = aeRealEstate.requiredChecks.individual.find((check) => check.spec.kind === 'source_of_funds')
    expect(funds?.appliesWhen).toBe('always')
  })

  it('uses no em dashes in its own copy', () => {
    const copy = JSON.stringify(aeRealEstate, (key, value) => (key === 'quote' ? undefined : value))
    expect(copy).not.toContain('—')
  })
})

describe('stub packs', () => {
  it('are typed, coloured and empty', () => {
    // ae.auditors was built on 9 December 2026: see ae-auditors.test.ts.
    // No stub is left. The loop stays for any pack added as a stub later.
    expect(aeAuditors.id).toBe('ae.auditors')
    expect(aeAuditors.colourToken).toBe('rose')
    const stubs: SectorPack[] = SECTOR_PACK_IDS.map((id) => SECTOR_PACKS[id]).filter((pack) => pack.status === 'not_built')
    expect(stubs.map((pack) => pack.id)).toEqual([])
    for (const pack of stubs) {
      expect(pack.triggers).toEqual([])
      expect(pack.riskFactors).toEqual([])
      expect(pack.redFlags).toEqual([])
      expect(pack.reportTypes).toEqual([])
      expect(pack.sanctionsRules).toEqual([])
      expect(pack.proceedRules).toEqual([])
      expect(pack.retention).toBeNull()
      expect(pack.scope).toEqual([])
      expect(pack.complianceOfficer).toBeNull()
      expect(pack.gaps).toEqual([])
      for (const kind of PARTY_KINDS) expect(pack.requiredChecks[kind]).toEqual([])
    }
  })

  it('sit in the registry beside the built pack', () => {
    expect(SECTOR_PACK_IDS).toEqual(['ae.real_estate', 'ae.dpms', 'ae.csp', 'ae.auditors'])
    expect(getSectorPack('ae.real_estate')).toBe(aeRealEstate)
    // ae.csp was built on 9 December 2026: see ae-csp.test.ts. Written so
    // that building another pack does not need this line changed again.
    const built = builtSectorPacks().map((pack) => pack.id)
    expect(built).toEqual(SECTOR_PACK_IDS.filter((id) => SECTOR_PACKS[id].status === 'built'))
    expect(built).toEqual(expect.arrayContaining(['ae.real_estate', 'ae.csp']))
    expect(aeCsp.colourToken).toBe('iris')
    // ae.dpms was built on the same day: see ae-dpms.test.ts.
    expect(aeDpms.colourToken).toBe('saffron')
  })
})

// Added by the independent review of the pack.
describe('review: the cited row supports the rule as worded', () => {
  const fullRows = JSON.parse(readFileSync(`${root}docs/regulatory/requirements.json`, 'utf8')) as (RequirementRow & { requirement: string })[]
  const fullById = new Map(fullRows.map((row) => [row.id, row]))

  it('words a rule as "must", "barred" or "may only" only where the cited row is that strong', () => {
    const worded: { id: string; text: string; source: RuleSource }[] = []
    for (const kind of PARTY_KINDS) for (const check of aeRealEstate.requiredChecks[kind]) worded.push({ id: check.id, text: check.text, source: check.source })
    for (const trigger of aeRealEstate.triggers) worded.push({ id: trigger.id, text: trigger.text, source: trigger.source })
    for (const rule of aeRealEstate.sanctionsRules) worded.push({ id: rule.id, text: rule.text, source: rule.source })
    for (const rule of aeRealEstate.proceedRules) worded.push({ id: rule.id, text: rule.text, source: rule.source })
    for (const report of aeRealEstate.reportTypes) {
      worded.push({ id: report.code, text: report.description, source: report.source })
      if (report.holdAfterReporting) worded.push({ id: `${report.code}.hold`, text: report.holdAfterReporting.text, source: report.holdAfterReporting.source })
    }
    for (const factor of aeRealEstate.riskFactors) {
      worded.push({ id: factor.id, text: factor.reason, source: factor.source })
      if (factor.minimumRating) worded.push({ id: `${factor.id}.floor`, text: factor.minimumRating.text, source: factor.minimumRating.source })
    }
    const weak: string[] = []
    for (const item of worded) {
      if (!/\bmust\b|\bbarred\b|\bmay only\b/i.test(item.text) || item.source.kind !== 'guidance') continue
      const row = fullById.get(item.source.requirementId)
      // "shall", "prohibited" and "punished" were added when the law, the
      // Executive Regulations and Cabinet Resolution 74 of 2020 became sources.
      const strong = /\bmust\b|\bshall\b|required|obliged|may only|mandatory|not permitted|prohibited|punished/i.test(`${row?.requirement ?? ''} ${row?.quote ?? ''}`)
      if (!strong) weak.push(`${item.id} cites ${item.source.requirementId}`)
    }
    expect(weak).toEqual([])
  })

  it('cites a row about any cash, not only high-value cash, for the cash risk factor', () => {
    const factor = aeRealEstate.riskFactors.find((candidate) => candidate.id === 're.cash_payment')
    expect(factor?.source).toMatchObject({ kind: 'guidance', requirementId: 'RE-045' })
    expect(factor?.source.kind === 'guidance' ? factor.source.quote : '').toContain('involving cash')
    expect(factor?.reason).not.toMatch(/high.value/i)
  })

  it('cites the row that extends screening to beneficial owners and relevant parties', () => {
    for (const kind of PARTY_KINDS) {
      const check = aeRealEstate.requiredChecks[kind].find((candidate) => candidate.spec.kind === 'sanctions_screening')
      // TF-016 is the cabinet resolution row that lists beneficial owners and
      // related parties. RE-052 is the guidance row the first version cited.
      expect(check?.source).toMatchObject({ requirementId: 'TF-015' })
      expect(check?.supportingSources?.map((source) => (source.kind === 'guidance' ? source.requirementId : ''))).toEqual([
        'TF-016',
        'TF-017',
        'RE-052',
        'RE-026',
      ])
    }
    expect(listSourcedRules(aeRealEstate).filter((rule) => rule.ruleType === 'required_check_supporting').length).toBeGreaterThan(0)
  })

  it('does not make source of wealth automatic for domestic or former politically exposed persons', () => {
    const check = aeRealEstate.requiredChecks.individual.find((candidate) => candidate.spec.kind === 'source_of_wealth')
    const categories = check?.spec.kind === 'source_of_wealth' ? check.spec.pepCategories : []
    expect(categories).not.toContain('domestic')
    expect(categories).not.toContain('former')
    expect(categories).toContain('foreign')
    const floor = aeRealEstate.riskFactors.find((factor) => factor.id === 're.pep_domestic_or_former')
    expect(floor?.minimumRating).toBeUndefined()
  })

  it('hides from agents every risk factor and proceed rule that shows a sanctions match or a report', () => {
    expect(aeRealEstate.riskFactors.filter((factor) => factor.visibility === 'officer_only').map((factor) => factor.id)).toEqual([
      're.partial_sanctions_match',
      're.red_flags_recorded',
      're.suspicion_reported',
    ])
    expect(aeRealEstate.proceedRules.filter((rule) => rule.visibility === 'officer_only').map((rule) => rule.kind)).toEqual([
      'confirmed_sanctions_match',
      'sanctions_match_unresolved',
      'partial_match_suspended',
      'high_risk_country_hold',
    ])
    // Every sanctions step is for the officer: none is a proceed rule shown to all.
    for (const rule of aeRealEstate.proceedRules) {
      if (rule.visibility === 'all') expect(rule.text).not.toMatch(/sanction|match|FIU|report/i)
    }
  })

  it('keeps every deadline that no source gives as null or unconfirmed', () => {
    for (const trigger of aeRealEstate.triggers) {
      // A day count is held only where a row read states that number of days.
      if (trigger.deadline?.kind === 'business_days') {
        const source = trigger.deadlineSource
        expect(source?.kind, trigger.id).toBe('guidance')
        const row = source?.kind === 'guidance' ? rowsById.get(source.requirementId) : undefined
        expect(`${row?.quote ?? ''}`, trigger.id).toMatch(new RegExp(`\\b${trigger.deadline.days} business days`))
      }
      if (trigger.reportType === 'REAR' || trigger.reportType === 'HRC') expect(trigger.deadline, trigger.id).toBeNull()
      if (trigger.deadline?.kind === 'without_delay') expect(trigger.deadlineSource?.kind, trigger.id).toBe('guidance')
    }
  })

  it('carries the reading questions on the triggers they qualify', () => {
    const byId = new Map(aeRealEstate.triggers.map((trigger) => [trigger.id, trigger.openQuestions]))
    expect(byId.get('rear.cash')).toEqual([3, 4, 26])
    expect(byId.get('hrc.high_risk_country')).toEqual([12, 28])
    for (const trigger of aeRealEstate.triggers) {
      for (const number of trigger.openQuestions) {
        expect(openQuestionNumbers.has(number), `${trigger.id} q${number}`).toBe(true)
        expect(aeRealEstate.gaps.some((gap) => gap.openQuestion === number), `${trigger.id} gap ${number}`).toBe(true)
      }
    }
  })

  it('ships no country, no list address and no web address beyond the source documents', () => {
    const text = readFileSync(fileURLToPath(new URL('./ae-real-estate.ts', import.meta.url)), 'utf8')
    expect(text).not.toMatch(/https?:\/\//)
    const strings = JSON.stringify({ ...aeRealEstate, sources: [], redFlags: [] })
    const urls = [...strings.matchAll(/https?:\/\/[^"\\ ]+/g)].map((match) => match[0])
    const allowed = new Set(Object.values(GUIDANCE_DOCUMENTS).map((document) => document.url))
    for (const url of urls) expect(allowed.has(url), url).toBe(true)
  })
})

describe('high-risk country data', () => {
  it('names only the jurisdictions the circular names, each with its row and date', () => {
    expect(AE_HIGH_RISK_COUNTRIES.map((country) => [country.code, country.category])).toEqual([
      ['KP', 'countermeasures'],
      ['IR', 'countermeasures'],
      ['MM', 'enhanced_due_diligence'],
    ])
    const names: Record<string, string> = { KP: 'Korea', IR: 'Iran', MM: 'Myanmar' }
    for (const country of AE_HIGH_RISK_COUNTRIES) {
      expect(country.asOf).toBe('2026-06-19')
      for (const source of [country.source, country.measures]) {
        const original = rowsById.get(source.requirementId)
        expect(original?.source).toBe('moet-aml-002-2026')
        expect(source.quote).toBe(original?.quote)
        expect(source.instrument).toBe('circular')
      }
      // The row cited must itself print the name.
      const row = rowsById.get(country.source.requirementId) as RequirementRow & { requirement: string }
      expect(`${row.quote} ${row.requirement}`).toContain(names[country.code])
    }
    expect(AE_HIGH_RISK_COUNTRIES_CIRCULAR.issuedSource.quote).toContain('24 September 2026')
    expect(AE_HIGH_RISK_COUNTRIES_CIRCULAR.basisSource.quote).toContain('19 June 2026')
  })

  it('gives the engine a dated, sourced list, and the pack itself still ships none', () => {
    const list = aeHighRiskCountryList()
    expect(list).toMatchObject({ countries: ['KP', 'IR', 'MM'], asOf: '2026-06-19' })
    expect(list.sourceUrl).toBe(GUIDANCE_DOCUMENTS['moet-aml-002-2026'].url)
    expect(checkCountryList(list, 'x').usable).toBe(true)
    // Circular 7 of 2025 has Iran in its title, so only the other names are checked.
    expect(JSON.stringify({ ...aeRealEstate, redFlags: [] })).not.toMatch(/Myanmar|Korea|DPRK/)
  })
})
