import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { GUIDANCE_DOCUMENTS } from '../sectors/guidance-rows'
import type { RiskAssessmentRow } from './store'
import {
  addMonths,
  BRA_DIMENSION_IDS,
  BRA_DIMENSIONS,
  BRA_RULES,
  braGaps,
  braRecordFacts,
  braRevisions,
  braSignOffs,
  braState,
  braSuggestions,
  completionRecords,
  courseRecords,
  currentCourses,
  daysBetween,
  DEFAULT_COURSE_ROLES,
  diffBra,
  emptyBra,
  isOverride,
  memberCourseState,
  memberTraining,
  outsideAppetite,
  POLICY_RULES,
  POLICY_TOPICS,
  policyApprovals,
  policyEntry,
  policyRegister,
  policyVersions,
  PROGRAMME_ROWS,
  PROGRAMME_SUBJECT,
  programmeRow,
  programmeSource,
  readProgrammeRows,
  reviewState,
  roleTrainingRequirement,
  sharePercent,
  suggestInherent,
  suggestOverall,
  suggestResidual,
  TRAINING_AUDIENCES,
  TRAINING_CONTENT,
  TRAINING_RULES,
  type BraContent,
  type BraRevision,
  type BraSignOff,
  type CompletionRecord,
  type CourseRecord,
  type PolicyApprovalRecord,
  type PolicyVersionRecord,
  type ProgrammeRecord,
} from './programme'

interface RequirementRow {
  id: string
  source: string
  instrument: string
  section: string
  page: number
  quote: string
}

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const requirements = JSON.parse(readFileSync(`${root}docs/regulatory/requirements.json`, 'utf8')) as RequirementRow[]
const byId = new Map(requirements.map((row) => [row.id, row]))

function complete(): BraContent {
  const content = emptyBra()
  content.methodology = 'Likelihood and impact per factor, three levels each, reviewed by the officer.'
  content.appetite = 'medium'
  content.nationalAssessment = 'The sector guidance rates real estate inherent risk as high.'
  for (const id of BRA_DIMENSION_IDS) {
    content.dimensions[id] = { likelihood: 'medium', impact: 'medium', evidence: '', controls: 'Checks on every party.', controlStrength: 'adequate', residual: 'medium', rationale: '' }
  }
  content.overall = 'medium'
  return content
}

describe('programme sources', () => {
  it('copies every cited row word for word from requirements.json', () => {
    expect(Object.keys(PROGRAMME_ROWS).length).toBeGreaterThan(50)
    for (const row of Object.values(PROGRAMME_ROWS)) {
      const original = byId.get(row.id)
      expect(original, row.id).toBeDefined()
      expect(row.quote, row.id).toBe(original?.quote)
      expect(row.section, row.id).toBe(original?.section)
      expect(row.page, row.id).toBe(original?.page)
      expect(row.source, row.id).toBe(original?.source)
      expect(GUIDANCE_DOCUMENTS[row.source].instrument ?? 'guidance', row.id).toBe(original?.instrument)
    }
  })

  it('cites at least one row for every dimension, topic, content item and rule group', () => {
    for (const dimension of BRA_DIMENSIONS) expect(dimension.sources.length, dimension.id).toBeGreaterThan(0)
    for (const topic of POLICY_TOPICS) expect(topic.sources.length, topic.id).toBeGreaterThan(0)
    for (const [id, sources] of Object.entries(TRAINING_CONTENT)) expect(sources.length, id).toBeGreaterThan(0)
    for (const group of [BRA_RULES, POLICY_RULES, TRAINING_RULES]) for (const value of Object.values(group)) expect([value].flat().length).toBeGreaterThan(0)
    for (const audience of Object.values(TRAINING_AUDIENCES)) expect(audience.source.requirementId).toBe('DG-110')
  })

  it('names the risk factors the Executive Regulations list', () => {
    expect(BRA_DIMENSIONS.find((d) => d.id === 'customers')?.sources[0]?.requirementId).toBe('ER-022')
    expect(BRA_DIMENSIONS.find((d) => d.id === 'proliferation_financing')?.sources.map((source) => source.requirementId)).toEqual(['DG-009', 'RE-004'])
  })

  it('refuses an id it does not hold', () => {
    expect(() => programmeSource('XX-999')).toThrow(/No row/)
  })
})

describe('business risk assessment: suggestions', () => {
  it('reads inherent risk off the likelihood and impact matrix', () => {
    expect(suggestInherent('low', 'low')).toBe('low')
    expect(suggestInherent('low', 'medium')).toBe('low')
    expect(suggestInherent('low', 'high')).toBe('medium')
    expect(suggestInherent('medium', 'medium')).toBe('medium')
    expect(suggestInherent('medium', 'high')).toBe('high')
    expect(suggestInherent('high', 'high')).toBe('high')
    expect(suggestInherent(null, 'high')).toBeNull()
  })

  it('lowers the rating one step for strong controls only', () => {
    expect(suggestResidual('high', 'strong')).toBe('medium')
    expect(suggestResidual('medium', 'strong')).toBe('low')
    expect(suggestResidual('low', 'strong')).toBe('low')
    expect(suggestResidual('high', 'adequate')).toBe('high')
    expect(suggestResidual('high', 'weak')).toBe('high')
    expect(suggestResidual(null, 'strong')).toBeNull()
  })

  it('suggests the highest residual rating as the overall one', () => {
    const content = complete()
    content.dimensions.countries.residual = 'high'
    expect(suggestOverall(content)).toBe('high')
    expect(suggestOverall(emptyBra())).toBeNull()
  })

  it('flags residual risk above the appetite', () => {
    const content = complete()
    content.appetite = 'low'
    expect(outsideAppetite(content)).toEqual([...BRA_DIMENSION_IDS])
    content.appetite = 'high'
    expect(outsideAppetite(content)).toEqual([])
    content.appetite = null
    expect(outsideAppetite(content)).toEqual([])
  })
})

describe('business risk assessment: sign-off gaps', () => {
  it('lists everything missing from an empty assessment', () => {
    const gaps = braGaps(emptyBra())
    expect(gaps).toContainEqual({ kind: 'methodology' })
    expect(gaps).toContainEqual({ kind: 'appetite' })
    expect(gaps).toContainEqual({ kind: 'national_assessment' })
    expect(gaps).toContainEqual({ kind: 'overall' })
    expect(gaps.filter((gap) => gap.kind === 'dimension')).toHaveLength(BRA_DIMENSION_IDS.length * 5)
  })

  it('has no gaps when complete', () => {
    expect(braGaps(complete())).toEqual([])
  })

  it('asks for a rationale when the officer departs from the suggestion', () => {
    const content = complete()
    content.dimensions.transactions.residual = 'low'
    expect(isOverride(content.dimensions.transactions)).toBe(true)
    expect(braGaps(content)).toContainEqual({ kind: 'dimension', dimension: 'transactions', field: 'rationale' })
    content.dimensions.transactions.rationale = 'Every cash deal goes to the officer first.'
    expect(braGaps(content)).toEqual([])
    content.overall = 'low'
    expect(braGaps(content)).toContainEqual({ kind: 'overall_rationale' })
  })

  it('treats blank text as missing', () => {
    const content = complete()
    content.methodology = '   '
    content.dimensions.customers.controls = '\n'
    expect(braGaps(content)).toEqual([{ kind: 'methodology' }, { kind: 'dimension', dimension: 'customers', field: 'controls' }])
  })
})

describe('business risk assessment: versions', () => {
  const rev = (id: string, version: number, at: string, content: BraContent = complete()): BraRevision => ({ id, version, content, savedBy: 'u', savedAt: at })
  const sign = (id: string, revisionId: string, version: number, at: string, reviewDue: string): BraSignOff => ({ id, revisionId, version, signedBy: 'u', signedAt: at, reviewDue, seniorManagement: null })

  it('is empty before anything is saved', () => {
    const state = braState([], [], '2026-12-09')
    expect(state).toMatchObject({ versions: [], current: null, draft: null, nextDraftVersion: 1, review: 'not_signed', daysToReview: null })
  })

  it('keeps a draft open until it is signed, then drafts the next version', () => {
    const revisions = [rev('r1', 1, '2026-12-01T00:00:00Z'), rev('r2', 1, '2026-12-02T00:00:00Z')]
    let state = braState(revisions, [], '2026-12-09')
    expect(state.draft?.revision.id).toBe('r2')
    expect(state.draft?.saves).toBe(2)
    expect(state.nextDraftVersion).toBe(1)

    const signOffs = [sign('s1', 'r2', 1, '2026-12-03T00:00:00Z', '2027-12-03')]
    state = braState(revisions, signOffs, '2026-12-09')
    expect(state.current?.version).toBe(1)
    expect(state.draft).toBeNull()
    expect(state.nextDraftVersion).toBe(2)
    expect(state.review).toBe('current')

    const more = [...revisions, rev('r3', 2, '2026-12-05T00:00:00Z')]
    state = braState(more, signOffs, '2026-12-09')
    expect(state.versions.map((v) => v.version)).toEqual([1, 2])
    expect(state.current?.revision.id).toBe('r2')
    expect(state.draft?.revision.id).toBe('r3')
  })

  it('shows the signed revision of a version, not a later save of it', () => {
    const revisions = [rev('r1', 1, '2026-12-01T00:00:00Z'), rev('r2', 1, '2026-12-02T00:00:00Z')]
    const state = braState(revisions, [sign('s1', 'r1', 1, '2026-12-03T00:00:00Z', '2027-01-01')], '2026-12-09')
    expect(state.current?.revision.id).toBe('r1')
  })

  it('ignores a sign-off for a revision that is not there, and a second sign-off of the same version', () => {
    const revisions = [rev('r1', 1, '2026-12-01T00:00:00Z')]
    expect(braState(revisions, [sign('s0', 'nope', 1, '2026-12-02T00:00:00Z', '2027-01-01')], '2026-12-09').current).toBeNull()
    const twice = braState(revisions, [sign('s1', 'r1', 1, '2026-12-02T00:00:00Z', '2027-01-01'), sign('s2', 'r1', 1, '2026-12-03T00:00:00Z', '2028-01-01')], '2026-12-09')
    expect(twice.current?.signOff?.id).toBe('s1')
  })

  it('reads the review date', () => {
    expect(reviewState(null, '2026-12-09')).toBe('not_signed')
    expect(reviewState('2026-12-08', '2026-12-09')).toBe('overdue')
    expect(reviewState('2026-12-20', '2026-12-09')).toBe('due_soon')
    expect(reviewState('2027-12-09', '2026-12-09')).toBe('current')
    expect(daysBetween('2026-12-09', '2026-12-08')).toBe(-1)
  })

  it('adds months and holds the day inside a short month', () => {
    expect(addMonths('2026-12-09', 12)).toBe('2027-12-09')
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28')
  })

  it('lists every field that changed between two versions', () => {
    const before = complete()
    const after = structuredClone(before)
    after.appetite = 'low'
    after.dimensions.countries.likelihood = 'high'
    after.dimensions.countries.evidence = 'Two customers linked to listed jurisdictions.'
    after.methodology = `${before.methodology}  `
    expect(diffBra(before, after)).toEqual([
      { dimension: null, field: 'appetite', before: 'medium', after: 'low' },
      { dimension: 'countries', field: 'likelihood', before: 'medium', after: 'high' },
      { dimension: 'countries', field: 'evidence', before: null, after: 'Two customers linked to listed jurisdictions.' },
    ])
    expect(diffBra(before, structuredClone(before))).toEqual([])
  })
})

describe('business risk assessment: facts from the records', () => {
  const input = {
    deals: [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }, { id: 'd4' }],
    payments: [
      { dealId: 'd1', method: 'cash', thirdPartyPayer: false, virtualAssetConversion: 'none' },
      { dealId: 'd1', method: 'cash', thirdPartyPayer: true, virtualAssetConversion: 'none' },
      { dealId: 'd2', method: 'bank_transfer', thirdPartyPayer: false, virtualAssetConversion: 'from_virtual_asset' },
      { dealId: 'gone', method: 'cash', thirdPartyPayer: false, virtualAssetConversion: 'none' },
    ],
    dealParties: [
      { dealId: 'd1', partyId: 'p1' },
      { dealId: 'd2', partyId: 'p2' },
      { dealId: 'd3', partyId: 'p1' },
      { dealId: 'd4', partyId: 'p3' },
    ],
    parties: [
      { id: 'p1', kind: 'individual', residenceCountry: 'IR', nationalityCountry: 'AE' },
      { id: 'p2', kind: 'company', residenceCountry: 'AE', nationalityCountry: null },
      { id: 'p3', kind: 'legal_arrangement', residenceCountry: null, nationalityCountry: 'kp' },
      { id: 'p4', kind: 'company', residenceCountry: 'MM', nationalityCountry: null },
    ],
    highRiskCountries: ['KP', 'IR', 'MM'],
    highRiskListAsOf: '2026-06-19',
  }

  it('counts deals with cash, virtual assets and a third-party payer, and customers by kind and country', () => {
    expect(braRecordFacts(input)).toEqual({
      deals: 4,
      dealsWithCash: 1,
      dealsWithVirtualAssets: 1,
      dealsWithThirdPartyPayer: 1,
      customers: 3,
      companyCustomers: 2,
      customersFromHighRiskCountries: 2,
      highRiskCountriesSeen: ['IR', 'KP'],
      highRiskListAsOf: '2026-06-19',
    })
  })

  it('turns the facts into suggestions, and offers none without deals', () => {
    const suggestions = braSuggestions(braRecordFacts(input))
    expect(suggestions.map((item) => `${item.dimension}:${item.kind}:${item.count}/${item.total}`)).toEqual([
      'customers:company_customers:2/3',
      'countries:high_risk_countries:2/3',
      'transactions:cash:1/4',
      'transactions:virtual_assets:1/4',
      'transactions:third_party_payer:1/4',
    ])
    expect(braSuggestions(braRecordFacts({ ...input, deals: [] }))).toEqual([])
    expect(sharePercent(1, 4)).toBe(25)
    expect(sharePercent(0, 0)).toBe(0)
  })
})

describe('policies register', () => {
  const topic = POLICY_TOPICS[0]!
  const version = (id: string, n: number, reviewDue: string, at = `2026-12-0${n}T00:00:00Z`): PolicyVersionRecord => ({
    id,
    topicId: topic.id,
    version: n,
    title: 'Risk assessment policy',
    ownerUserId: 'u',
    body: 'Text',
    document: null,
    reviewDue,
    savedBy: 'u',
    savedAt: at,
  })
  const approve = (id: string, v: PolicyVersionRecord): PolicyApprovalRecord => ({ id, topicId: v.topicId, versionId: v.id, version: v.version, approvedBy: 'u', approvedAt: v.savedAt, seniorManagement: null })

  it('lists every topic, and the policy topics cover what DG-126 and ER-082 name', () => {
    expect(policyRegister([], [], '2026-12-09').map((entry) => entry.status)).toEqual(POLICY_TOPICS.map(() => 'missing'))
    const cited = new Set(POLICY_TOPICS.flatMap((item) => item.sources.map((source) => source.requirementId)))
    for (const id of ['DG-126', 'ER-082', 'ER-084', 'ER-085', 'ER-086', 'RE-013']) expect(cited.has(id), id).toBe(true)
  })

  it('reads missing, awaiting approval, approved, due soon and overdue', () => {
    const v1 = version('v1', 1, '2027-12-01')
    expect(policyEntry(topic, [v1], [], '2026-12-09').status).toBe('awaiting_approval')
    expect(policyEntry(topic, [v1], [approve('a1', v1)], '2026-12-09').status).toBe('approved')
    expect(policyEntry(topic, [v1], [approve('a1', v1)], '2027-11-20').status).toBe('review_due_soon')
    const past = version('v1', 1, '2026-06-30')
    const entry = policyEntry(topic, [past], [approve('a1', past)], '2026-12-09')
    expect(entry.status).toBe('review_overdue')
    expect(entry.daysToReview).toBeLessThan(0)
    expect(policyEntry(topic, [past], [], '2026-12-09').status).toBe('review_overdue')
  })

  it('keeps an overdue approved policy overdue while a revision waits, and clears it once the revision is approved', () => {
    const v1 = version('v1', 1, '2026-06-30')
    const v2 = version('v2', 2, '2027-12-01')
    const waiting = policyEntry(topic, [v1, v2], [approve('a1', v1)], '2026-12-09')
    expect(waiting.status).toBe('review_overdue')
    expect(waiting.pending?.id).toBe('v2')
    expect(waiting.approved?.record.id).toBe('v1')
    const done = policyEntry(topic, [v1, v2], [approve('a1', v1), approve('a2', v2)], '2026-12-09')
    expect(done.status).toBe('approved')
    expect(done.versions.map((row) => row.record.version)).toEqual([1, 2])
  })
})

describe('training tracker', () => {
  const course = (over: Partial<CourseRecord> = {}): CourseRecord => ({
    id: 'c1-r1',
    courseId: 'c1',
    title: 'Induction',
    content: ['laws_and_regulations'],
    roles: [...DEFAULT_COURSE_ROLES],
    dueBy: '2027-01-31',
    repeatMonths: null,
    savedBy: 'u',
    savedAt: '2026-12-01T00:00:00Z',
    ...over,
  })
  const done = (userId: string, completedOn: string, courseId = 'c1'): CompletionRecord => ({ id: `${userId}-${completedOn}`, courseId, userId, completedOn, evidence: 'Certificate DEMO-1', recordedBy: 'u', recordedAt: `${completedOn}T10:00:00Z` })

  it('says who must be trained, from DG-110, and leaves a viewer not confirmed', () => {
    expect(roleTrainingRequirement('agent')).toEqual({ required: 'yes', audience: 'frontline' })
    expect(roleTrainingRequirement('officer')).toEqual({ required: 'yes', audience: 'compliance' })
    expect(roleTrainingRequirement('owner')).toEqual({ required: 'yes', audience: 'senior_management' })
    expect(roleTrainingRequirement('viewer')).toEqual({ required: 'not_confirmed' })
    expect(DEFAULT_COURSE_ROLES).toEqual(['owner', 'admin', 'officer', 'deputy_officer', 'agent'])
  })

  it('marks a member with no training at all as outstanding', () => {
    expect(memberTraining({ userId: 'a', role: 'agent' }, [], [], '2026-12-09').status).toBe('outstanding')
    expect(memberTraining({ userId: 'a', role: 'agent' }, [course()], [], '2026-12-09').status).toBe('outstanding')
    expect(memberTraining({ userId: 'v', role: 'viewer' }, [], [], '2026-12-09').status).toBe('not_required')
  })

  it('marks a member overdue after the due date, and complete once trained', () => {
    expect(memberTraining({ userId: 'a', role: 'agent' }, [course()], [], '2027-02-01').status).toBe('overdue')
    expect(memberTraining({ userId: 'a', role: 'agent' }, [course()], [done('a', '2026-12-05')], '2027-02-01').status).toBe('complete')
  })

  it('makes a repeating course due again after the interval', () => {
    const yearly = course({ repeatMonths: 12 })
    const state = memberCourseState(yearly, { userId: 'a', role: 'agent' }, [done('a', '2025-11-01')], '2026-12-09')
    expect(state).toMatchObject({ status: 'overdue', dueOn: '2026-11-01' })
    expect(memberCourseState(yearly, { userId: 'a', role: 'agent' }, [done('a', '2025-11-01'), done('a', '2026-11-15')], '2026-12-09')).toMatchObject({ status: 'complete', dueOn: '2027-11-15' })
  })

  it('takes the worst course for the member, and ignores courses not meant for their role', () => {
    const second = course({ id: 'c2-r1', courseId: 'c2', title: 'Refresher', dueBy: '2026-12-01' })
    const forOfficers = course({ id: 'c3-r1', courseId: 'c3', title: 'Officers', roles: ['officer'], dueBy: '2026-01-01' })
    const state = memberTraining({ userId: 'a', role: 'agent' }, [course(), second, forOfficers], [done('a', '2026-12-05')], '2026-12-09')
    expect(state.status).toBe('overdue')
    expect(state.courses.find((item) => item.courseId === 'c3')?.status).toBe('not_required')
  })

  it('uses the latest record of each course', () => {
    const first = course()
    const renamed = course({ id: 'c1-r2', title: 'Induction 2027', savedAt: '2026-12-05T00:00:00Z' })
    expect(currentCourses([renamed, first]).map((item) => item.title)).toEqual(['Induction 2027'])
  })
})

describe('programme records in the risk assessment collection', () => {
  function asRow(id: string, row: ReturnType<typeof programmeRow>): RiskAssessmentRow {
    return { ...row, id, orgId: 'org', createdAt: '2026-12-09T00:00:00Z' }
  }

  it('round-trips every kind of record and skips party assessments', () => {
    const content = complete()
    const records: ProgrammeRecord[] = [
      { type: 'bra.revision', version: 1, content, savedBy: 'u', at: '2026-12-09T01:00:00Z' },
      { type: 'bra.signoff', revisionId: 'r1', version: 1, reviewDue: '2027-12-09', seniorManagement: { name: 'Omar Demo', role: 'Owner', approvedOn: '2026-12-09' }, signedBy: 'u', overall: 'medium', at: '2026-12-09T02:00:00Z' },
      { type: 'policy.version', topicId: 'sanctions', version: 1, title: 'Sanctions', ownerUserId: 'u', body: 'Text', document: null, reviewDue: '2027-01-01', savedBy: 'u', at: '2026-12-09T03:00:00Z' },
      { type: 'policy.approval', topicId: 'sanctions', versionId: 'p1', version: 1, seniorManagement: null, approvedBy: 'u', at: '2026-12-09T04:00:00Z' },
      { type: 'training.course', courseId: 'c1', title: 'Induction', content: ['red_flags'], roles: ['agent'], dueBy: null, repeatMonths: 12, savedBy: 'u', at: '2026-12-09T05:00:00Z' },
      { type: 'training.completion', courseId: 'c1', userId: 'a', completedOn: '2026-12-08', evidence: 'Sheet', recordedBy: 'u', at: '2026-12-09T06:00:00Z' },
    ]
    const ids = ['r1', 's1', 'p1', 'a1', 'c1-r1', 'x1']
    const rows = records.map((record, index) => asRow(ids[index]!, programmeRow(record, '2026.12.0')))
    const party: RiskAssessmentRow = { id: 'party-row', orgId: 'org', createdAt: '2026-12-09T00:00:00Z', subjectType: 'party', subjectId: 'p', score: 3, rating: 'high', factors: [], engineVersion: 'engine/1', packVersion: '1' }
    const stored = readProgrammeRows([party, ...rows.reverse()])
    expect(stored.map((item) => item.id)).toEqual(ids)
    expect(rows.every((row) => row.subjectType === PROGRAMME_SUBJECT)).toBe(true)
    expect(rows.find((row) => row.id === 's1')?.rating).toBe('medium')
    expect(braRevisions(stored)[0]?.content).toEqual(content)
    expect(braSignOffs(stored)[0]).toMatchObject({ revisionId: 'r1', reviewDue: '2027-12-09' })
    expect(policyVersions(stored)[0]).toMatchObject({ topicId: 'sanctions', title: 'Sanctions' })
    expect(policyApprovals(stored)[0]).toMatchObject({ versionId: 'p1' })
    expect(courseRecords(stored)[0]).toMatchObject({ courseId: 'c1', repeatMonths: 12 })
    expect(completionRecords(stored)[0]).toMatchObject({ userId: 'a', completedOn: '2026-12-08' })
  })

  it('skips a programme row of an unknown shape', () => {
    const odd: RiskAssessmentRow = { id: 'odd', orgId: 'org', createdAt: '2026-12-09T00:00:00Z', subjectType: PROGRAMME_SUBJECT, subjectId: 'x', score: 0, rating: 'none', factors: [{ weight: 0, reason: 'x', evidenceEventId: null, record: { type: 'nope', at: '' } }], engineVersion: 'programme/1', packVersion: '1' }
    expect(readProgrammeRows([odd])).toEqual([])
  })
})
