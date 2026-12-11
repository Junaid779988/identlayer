/**
 * The business-wide risk assessment (console, /console/risk).
 *
 * The law asks every business to identify, assess, document and keep up to
 * date the risks of its own business, and to give the study to the
 * supervisor on request (FL-049, FL-050, ER-023). The officer drafts it here,
 * one factor at a time; the software suggests from the organisation's own
 * records and from a simple matrix, and never sets a rating. A named officer
 * signs it off with a review date. Every save and every sign-off is a new
 * record: earlier versions stay readable, with the changes between them.
 */
import {
  addMonths,
  BRA_DIMENSION_IDS,
  BRA_DIMENSIONS,
  BRA_RULES,
  BRA_SUGGESTED_REVIEW_MONTHS,
  braGaps,
  braRecordFacts,
  braRevisions,
  braSignOffs,
  braState,
  braSuggestions,
  CONTROL_STRENGTHS,
  diffBra,
  emptyBra,
  outsideAppetite,
  RISK_LEVELS,
  suggestInherent,
  suggestOverall,
  suggestResidual,
  type BraChange,
  type BraContent,
  type BraDimensionId,
  type BraGap,
  type BraState,
  type CountryListReassessment,
  type BraSuggestion,
  type BraVersion,
  type ReviewState,
  type RiskLevel,
  type SeniorManagementApproval,
  type RiskAssessmentRow,
  readProgrammeRows,
  type Store,
} from '@identlayer/core'
import { z } from 'zod'
import { actorView, type ActorView, type SourceView } from './_console'
import { notFound, packFor, parse, today, UseCaseError, type Ctx } from './_ctx'
import { countryListStampFor, countryListViewFor, highRiskCountriesFor, ratingReassessment, recordStaleRatings, type CountryListView } from './_countries'
import { appendProgramme, isoDay, programmeAbilities, readProgramme, requireProgrammeReader, requireProgrammeSigner, requireProgrammeWriter, seniorManagementInput, sourceViews } from './_programme'
import { fill, WORDS } from './_words'

/* Input ------------------------------------------------------------------- */

const level = z.enum(RISK_LEVELS).nullable()
const text = (max: number) => z.string().max(max, fill(WORDS.shared.keepUnder, { max }))

const dimensionInput = z.object({
  likelihood: level,
  impact: level,
  evidence: text(4000),
  controls: text(4000),
  controlStrength: z.enum(CONTROL_STRENGTHS).nullable(),
  residual: level,
  rationale: text(2000),
})

export const braContentInput = z.object({
  methodology: text(6000),
  appetite: level,
  nationalAssessment: text(4000),
  dimensions: z.object(Object.fromEntries(BRA_DIMENSION_IDS.map((id) => [id, dimensionInput])) as Record<BraDimensionId, typeof dimensionInput>),
  overall: level,
  overallRationale: text(2000),
})

export const saveBusinessRiskDraftInput = z.object({
  content: braContentInput,
  /** The revision the officer started from: the latest draft save, or the signed version a revision starts from. Null for the first draft. */
  basedOnRevisionId: z.string().min(1).nullable(),
})
export type SaveBusinessRiskDraftInput = z.input<typeof saveBusinessRiskDraftInput>

export const signOffBusinessRiskInput = z.object({
  revisionId: z.string().min(1),
  reviewDue: isoDay,
  seniorManagement: seniorManagementInput,
})
export type SignOffBusinessRiskInput = z.input<typeof signOffBusinessRiskInput>

export const businessRiskVersionInput = z.object({ version: z.coerce.number().int().min(1) })
export type BusinessRiskVersionInput = z.input<typeof businessRiskVersionInput>

/* Views ------------------------------------------------------------------- */

export interface BraVersionSummary {
  version: number
  revisionId: string
  status: 'signed' | 'draft'
  savedAt: string
  savedBy: ActorView
  saves: number
  signedAt: string | null
  signedBy: ActorView | null
  reviewDue: string | null
  overall: RiskLevel | null
  seniorManagement: SeniorManagementApproval | null
}

export interface BraDimensionView {
  id: BraDimensionId
  sources: SourceView[]
}

export interface BraRulesView {
  duty: SourceView[]
  likelihoodAndImpact: SourceView[]
  methodology: SourceView[]
  appetite: SourceView[]
  nationalAssessment: SourceView[]
  controls: SourceView[]
  seniorManagement: SourceView[]
  review: SourceView[]
}

export interface BusinessRiskView {
  today: string
  versions: BraVersionSummary[]
  current: BraVersionSummary | null
  draft: BraVersionSummary | null
  nextDraftVersion: number
  review: ReviewState
  daysToReview: number | null
  /** What the builder opens with: the draft, else the signed version to revise from, else an empty assessment. */
  working: BraContent
  /** The revision the builder's next save is based on. */
  basedOnRevisionId: string | null
  /** What stops the draft from being signed off. Empty when it can be. Null when there is no draft. */
  gaps: BraGap[] | null
  suggestions: BraSuggestion[]
  /** The high-risk country list behind the country suggestion: its date and what it leaves out (country limits pass). Null outside the UAE. */
  countryList: CountryListView | null
  /**
   * The signed version in force was signed off against an earlier high-risk
   * country list, or before the sign-off recorded one (ratings pass; core
   * countryListReassessment on its row's country_list). Null when it was not,
   * when nothing is signed, or outside the UAE. Whether the assessment must be
   * revised when the list changes is open question 355; nothing is changed.
   */
  reassessment: CountryListReassessment | null
  dimensions: BraDimensionView[]
  rules: BraRulesView
  /** DG-152's "at least annually", offered as the review date. The officer chooses. */
  suggestedReviewDue: string
  canPrepare: boolean
  canSign: boolean
}

export interface BusinessRiskVersionView {
  summary: BraVersionSummary
  content: BraContent
  /** The version before, when there is one, and what changed since. */
  previous: BraVersionSummary | null
  changes: BraChange[]
  outsideAppetite: BraDimensionId[]
  /** Suggested inherent and residual ratings per factor, for reading the officer's choices against them. */
  suggested: Record<BraDimensionId, { inherent: RiskLevel | null; residual: RiskLevel | null }>
  suggestedOverall: RiskLevel | null
  dimensions: BraDimensionView[]
  latestVersion: number
}

function summary(version: BraVersion): BraVersionSummary {
  return {
    version: version.version,
    revisionId: version.revision.id,
    status: version.signOff === null ? 'draft' : 'signed',
    savedAt: version.revision.savedAt,
    savedBy: actorView(version.revision.savedBy),
    saves: version.saves,
    signedAt: version.signOff?.signedAt ?? null,
    signedBy: version.signOff === null ? null : actorView(version.signOff.signedBy),
    reviewDue: version.signOff?.reviewDue ?? null,
    overall: version.signOff === null ? null : version.revision.content.overall,
    seniorManagement: version.signOff?.seniorManagement ?? null,
  }
}

function dimensionsView(): BraDimensionView[] {
  return BRA_DIMENSIONS.map((dimension) => ({ id: dimension.id, sources: sourceViews(dimension.sources) }))
}

function rulesView(): BraRulesView {
  return {
    duty: sourceViews(BRA_RULES.duty),
    likelihoodAndImpact: sourceViews([BRA_RULES.likelihoodAndImpact]),
    methodology: sourceViews(BRA_RULES.methodology),
    appetite: sourceViews(BRA_RULES.appetite),
    nationalAssessment: sourceViews(BRA_RULES.nationalAssessment),
    controls: sourceViews(BRA_RULES.controls),
    seniorManagement: sourceViews(BRA_RULES.seniorManagement),
    review: sourceViews(BRA_RULES.review),
  }
}

async function stateOf(ctx: Ctx): Promise<BraState> {
  const stored = await readProgramme(ctx)
  return braState(braRevisions(stored), braSignOffs(stored), today(ctx))
}

/** Counts from the organisation's own deals, payments and customers. Suggestions only. */
async function suggestionsFor(ctx: Ctx): Promise<BraSuggestion[]> {
  const [deals, payments, dealParties, parties, pack] = await Promise.all([
    ctx.store.deals.list(ctx.orgId),
    ctx.store.payments.list(ctx.orgId),
    ctx.store.dealParties.list(ctx.orgId),
    ctx.store.parties.list(ctx.orgId),
    packFor(ctx),
  ])
  /* The list every customer assessment reads (_countries.ts), so the two never disagree (review of the country pass). */
  const list = highRiskCountriesFor(pack)
  const suggestions = braSuggestions(
    braRecordFacts({
      deals,
      payments,
      dealParties,
      parties,
      highRiskCountries: list?.countries ?? [],
      highRiskListAsOf: list?.asOf ?? '',
    }),
  )
  /* No list for this pack: no country count to suggest, rather than a count against nothing. */
  return list === undefined ? suggestions.filter((item) => item.kind !== 'high_risk_countries') : suggestions
}

/** The sign-off row of the version in force, or null when nothing is signed (stale pass: the daily ratings job reads it too). */
async function signOffRowInForce(ctx: Ctx, state: BraState): Promise<RiskAssessmentRow | null> {
  const signOff = state.current?.signOff ?? null
  if (signOff === null) return null
  return (await ctx.store.riskAssessments.list(ctx.orgId, { subjectType: 'programme' })).find((item) => item.id === signOff.id) ?? null
}

/**
 * The sign-off row in force, for the daily ratings job (jobs/run.ts), read
 * from the server's own store (a system context's store masks officer
 * material, so it reads no rating). The same state as stateOf. Reads only.
 */
export async function businessRiskSignOffInForce(store: Store, orgId: string, asOf: string): Promise<RiskAssessmentRow | null> {
  const rows = await store.riskAssessments.list(orgId, { subjectType: 'programme' })
  const stored = readProgrammeRows(rows)
  const signOff = braState(braRevisions(stored), braSignOffs(stored), asOf).current?.signOff ?? null
  return signOff === null ? null : (rows.find((row) => row.id === signOff.id) ?? null)
}

/**
 * Whether the signed version in force needs a new look because of the
 * high-risk country list. Its sign-off row holds the list (appendProgramme's
 * `countryList`). Reading writes nothing (stale pass): the officer-only
 * event is the daily ratings job's, or the next sign-off's.
 */
async function signedVersionReassessment(ctx: Ctx, state: BraState): Promise<CountryListReassessment | null> {
  const row = await signOffRowInForce(ctx, state)
  return row === null ? null : ratingReassessment(await packFor(ctx), row)
}

/** The builder: where the assessment stands, the draft to work on, and the suggestions. */
export async function businessRiskForOfficer(ctx: Ctx): Promise<BusinessRiskView> {
  await requireProgrammeReader(ctx)
  const state = await stateOf(ctx)
  const base = state.draft ?? state.current
  const abilities = await programmeAbilities(ctx)
  return {
    today: today(ctx),
    versions: state.versions.map(summary),
    current: state.current === null ? null : summary(state.current),
    draft: state.draft === null ? null : summary(state.draft),
    nextDraftVersion: state.nextDraftVersion,
    review: state.review,
    daysToReview: state.daysToReview,
    working: base === null ? emptyBra() : structuredClone(base.revision.content),
    basedOnRevisionId: base?.revision.id ?? null,
    gaps: state.draft === null ? null : braGaps(state.draft.revision.content),
    suggestions: await suggestionsFor(ctx),
    countryList: countryListViewFor(await packFor(ctx)),
    reassessment: await signedVersionReassessment(ctx, state),
    dimensions: dimensionsView(),
    rules: rulesView(),
    suggestedReviewDue: addMonths(today(ctx), BRA_SUGGESTED_REVIEW_MONTHS),
    ...abilities,
  }
}

/** One version, read only, with what changed since the version before. */
export async function businessRiskVersion(ctx: Ctx, input: BusinessRiskVersionInput): Promise<BusinessRiskVersionView> {
  await requireProgrammeReader(ctx)
  const { version } = parse(businessRiskVersionInput, input)
  const state = await stateOf(ctx)
  const found = state.versions.find((item) => item.version === version)
  if (found === undefined) throw notFound()
  const previous = state.versions.filter((item) => item.version < version).pop() ?? null
  const content = found.revision.content
  const suggested = Object.fromEntries(
    BRA_DIMENSION_IDS.map((id) => {
      const entry = content.dimensions[id]
      const inherent = suggestInherent(entry.likelihood, entry.impact)
      return [id, { inherent, residual: suggestResidual(inherent, entry.controlStrength) }]
    }),
  ) as BusinessRiskVersionView['suggested']
  return {
    summary: summary(found),
    content,
    previous: previous === null ? null : summary(previous),
    changes: previous === null ? [] : diffBra(previous.revision.content, content),
    outsideAppetite: outsideAppetite(content),
    suggested,
    suggestedOverall: suggestOverall(content),
    dimensions: dimensionsView(),
    latestVersion: state.versions[state.versions.length - 1]?.version ?? version,
  }
}

/** "Save draft". Every save is a new revision; a save after a sign-off starts the next version. */
export async function saveBusinessRiskDraft(ctx: Ctx, input: SaveBusinessRiskDraftInput): Promise<{ revisionId: string; version: number; saved: boolean }> {
  const user = await requireProgrammeWriter(ctx)
  const data = parse(saveBusinessRiskDraftInput, input)
  const state = await stateOf(ctx)
  const base = state.draft ?? state.current
  if ((base?.revision.id ?? null) !== data.basedOnRevisionId) {
    throw new UseCaseError('conflict', WORDS.businessRisk.savedByOther)
  }
  const content = data.content as BraContent
  /* Nothing changed since the last save of this draft: keep the record as it is. */
  if (state.draft !== null && diffBra(state.draft.revision.content, content).length === 0) return { revisionId: state.draft.revision.id, version: state.draft.version, saved: false }
  /* Nothing changed since the version in force: no new version that only repeats it. */
  if (state.draft === null && state.current !== null && diffBra(state.current.revision.content, content).length === 0) return { revisionId: state.current.revision.id, version: state.current.version, saved: false }
  const version = state.nextDraftVersion
  const revisionId = await appendProgramme(
    ctx,
    { type: 'bra.revision', version, content, savedBy: user.userId, at: ctx.now.toISOString() },
    { kind: 'programme.risk_assessment.saved', summary: `Business risk assessment version ${version} draft saved`, subjectId: 'business' },
  )
  return { revisionId, version, saved: true }
}

/* What each gap asks for is WORDS.businessRisk.gap, one line per BraGap kind; tsc holds the two together. */
WORDS.businessRisk.gap satisfies Record<BraGap['kind'], string>

/** "Sign off". The named officer signs the latest draft save, with a review date. */
export async function signOffBusinessRisk(ctx: Ctx, input: SignOffBusinessRiskInput): Promise<{ version: number; reviewDue: string }> {
  const user = await requireProgrammeSigner(ctx)
  const data = parse(signOffBusinessRiskInput, input)
  if (data.reviewDue <= today(ctx)) throw new UseCaseError('invalid_input', WORDS.businessRisk.reviewAfterToday, [`reviewDue: ${WORDS.businessRisk.reviewAfterTodayField}`])
  const state = await stateOf(ctx)
  const draft = state.draft
  if (draft === null) throw new UseCaseError('conflict', WORDS.businessRisk.noDraft)
  if (draft.revision.id !== data.revisionId) throw new UseCaseError('conflict', WORDS.businessRisk.draftChanged)
  const gaps = braGaps(draft.revision.content)
  if (gaps.length > 0) throw new UseCaseError('blocked', WORDS.businessRisk.notComplete, [...new Set(gaps.map((gap) => WORDS.businessRisk.gap[gap.kind]))])
  const overall = draft.revision.content.overall as RiskLevel
  /* Ratings pass: the sign-off records the high-risk country list the builder's country suggestion read, so a later list asks for a new look (businessRiskForOfficer). */
  const pack = await packFor(ctx)
  const stamp = countryListStampFor(pack)
  /*
   * Stale pass: the sign-off this replaces, if it went stale against the list, goes on the officer-only record first (recordStaleRatings).
   * Shares leftovers pass: in the same write as the new sign-off, strict, so the two commit together or not at all.
   */
  const replaced = await signOffRowInForce(ctx, state)
  const staleReason = replaced === null ? null : ratingReassessment(pack, replaced)
  await ctx.system.atomically(async () => {
    if (replaced !== null && staleReason !== null) await recordStaleRatings(ctx, pack, [{ row: replaced, reason: staleReason, subjectType: 'programme', subjectId: replaced.id }], { strict: true })
    await appendProgramme(
      ctx,
      { type: 'bra.signoff', revisionId: draft.revision.id, version: draft.version, reviewDue: data.reviewDue, seniorManagement: data.seniorManagement, signedBy: user.userId, overall, at: ctx.now.toISOString() },
      { kind: 'programme.risk_assessment.signed_off', summary: `Business risk assessment version ${draft.version} signed off`, subjectId: 'business' },
      { countryList: stamp },
    )
  })
  return { version: draft.version, reviewDue: data.reviewDue }
}
