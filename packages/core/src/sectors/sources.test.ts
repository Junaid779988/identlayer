import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  AE_REAL_ESTATE_DEFAULT_WEIGHTS,
  aeAuditors,
  aeCsp,
  aeDpms,
  aeRealEstate,
  builtSectorPacks,
  getSectorPack,
  GUIDANCE_DOCUMENTS,
  GUIDANCE_ROWS,
  listSourcedRules,
  PARTY_KINDS,
  RISK_METHODOLOGY_APPROVAL_SOURCE,
  SECTOR_PACK_IDS,
  SECTOR_PACKS,
} from './index'
import type { RuleSource, SectorPack } from './index'

interface RequirementRow {
  id: string
  source: string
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

describe('guidance rows', () => {
  it('match docs/regulatory/requirements.json word for word', () => {
    expect(Object.keys(GUIDANCE_ROWS).length).toBeGreaterThan(0)
    for (const [key, row] of Object.entries(GUIDANCE_ROWS)) {
      const original = rowsById.get(key)
      expect(original, `${key} is not in requirements.json`).toBeDefined()
      expect(row.id).toBe(key)
      expect(row.source).toBe(original?.source)
      expect(row.section).toBe(original?.section)
      expect(row.page).toBe(original?.page)
      expect(row.quote).toBe(original?.quote)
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
    expect(unconfirmed).toEqual([
      'ae.real_estate trigger tfs.confirmed_match_report q6',
      'ae.real_estate trigger tfs.partial_match_report q5',
    ])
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
    expect(aeRealEstate.sources.map((source) => source.id)).toEqual(['dnfbp-guidelines', 're-supplemental'])
  })

  it('pins the list of gaps, so none is added or dropped silently', () => {
    expect(aeRealEstate.gaps.map((gap) => gap.openQuestion)).toEqual([2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 17, 26, 27, 28])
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
      'REAR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR', 'AIF', 'AIFT', 'RFI',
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

  it('keeps records five years from the latest of five events', () => {
    expect(aeRealEstate.retention).toMatchObject({ years: 5, from: 'latest_of' })
    expect(aeRealEstate.retention?.events).toHaveLength(5)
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
    const expected: [SectorPack, string, string][] = [
      [aeDpms, 'ae.dpms', 'saffron'],
      [aeCsp, 'ae.csp', 'iris'],
      [aeAuditors, 'ae.auditors', 'rose'],
    ]
    for (const [pack, id, colour] of expected) {
      expect(pack.id).toBe(id)
      expect(pack.colourToken).toBe(colour)
      expect(pack.status).toBe('not_built')
      expect(pack.triggers).toEqual([])
      expect(pack.riskFactors).toEqual([])
      expect(pack.redFlags).toEqual([])
      expect(pack.reportTypes).toEqual([])
      expect(pack.sanctionsRules).toEqual([])
      expect(pack.proceedRules).toEqual([])
      expect(pack.retention).toBeNull()
      for (const kind of PARTY_KINDS) expect(pack.requiredChecks[kind]).toEqual([])
    }
  })

  it('sit in the registry beside the built pack', () => {
    expect(SECTOR_PACK_IDS).toEqual(['ae.real_estate', 'ae.dpms', 'ae.csp', 'ae.auditors'])
    expect(getSectorPack('ae.real_estate')).toBe(aeRealEstate)
    expect(builtSectorPacks().map((pack) => pack.id)).toEqual(['ae.real_estate'])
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
      const strong = /\bmust\b|required|obliged|may only|mandatory|not permitted/i.test(`${row?.requirement ?? ''} ${row?.quote ?? ''}`)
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
      expect(check?.supportingSources?.map((source) => (source.kind === 'guidance' ? source.requirementId : ''))).toEqual(['RE-052'])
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
      're.suspicion_reported',
    ])
    expect(aeRealEstate.proceedRules.filter((rule) => rule.visibility === 'officer_only').map((rule) => rule.kind)).toEqual([
      'confirmed_sanctions_match',
      'sanctions_match_unresolved',
      'high_risk_country_hold',
    ])
  })

  it('keeps every deadline that no source gives as null or unconfirmed', () => {
    for (const trigger of aeRealEstate.triggers) {
      if (trigger.deadline?.kind === 'business_days') expect(trigger.source.kind, trigger.id).toBe('unconfirmed')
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

  it('ships no country, no list address and no web address beyond the two guidance documents', () => {
    const text = readFileSync(fileURLToPath(new URL('./ae-real-estate.ts', import.meta.url)), 'utf8')
    expect(text).not.toMatch(/https?:\/\//)
    const strings = JSON.stringify({ ...aeRealEstate, sources: [], redFlags: [] })
    const urls = [...strings.matchAll(/https?:\/\/[^"\\ ]+/g)].map((match) => match[0])
    const allowed = new Set(Object.values(GUIDANCE_DOCUMENTS).map((document) => document.url))
    for (const url of urls) expect(allowed.has(url), url).toBe(true)
  })
})
