/**
 * The engagement workspace for officers (M13): the officer's file on an
 * engagement, the pack's red flags and risk factors, the officer's own
 * entries, and the reporting path the pack defines.
 *
 * Officer only. Every read starts with requireOfficerView (officer, deputy,
 * owner, or an assigned managed officer) and every judgement with
 * requireNamedOfficer. The officer's entries are rows of the append-only
 * risk assessments collection under the engagement's own subject
 * (packages/core platform/engagement.ts), which the store hides from staff,
 * and their events are officer-only. Decisions, suspicion reports and
 * enhanced checks go through the console's own use-cases (recordDecision,
 * flagSuspicion, recordEnhancedCheck), unchanged.
 */
import {
  assessmentVisibleToAll,
  assessRisk,
  confirmedControls,
  engagementControls,
  engagementObservations,
  engagementRecordRow,
  engagementRedFlags,
  engagementReportingPath,
  engagementService,
  engagementSubjectId,
  ENGAGEMENT_SUBJECT,
  packRedFlag,
  readEngagementRecords,
  recordedRedFlags,
  type EventRecord,
  type PartyKind,
  type PartyRow,
  type RiskRating,
  type RouteDeadline,
  type SectorPack,
  type RatingReassessment,
  type RiskAssessmentRow,
  type StoredRiskFactor,
  latestOf,
} from '@identlayer/core'
import { z } from 'zod'
import { emit, parse, requireNamedOfficer, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { actorView, mayDecide, mayPrepare, requireOfficerHere, requireOfficerView, sourceView, storedSourceView, type ActorView, type SourceView } from './_console'
import { clientOf, engagementFacts, engagementFor, engagementsVisible, ownersOf, partyCheckFacts, requireEngagementOrg, type IdentityFact } from './_engagement'
import { matchesFor, partyGraph, proceedFacts, sanctionsDecision, waitingMatches } from './_facts'
import { riskEvidenceFinder } from './_riskEvidence'
import { countryListStampFor, countryChangesOnRecord, ratingCountryNotes, ratingReassessment, recordStaleBeforeReassessing, riskCountries } from './_countries'

const PEP_CATEGORIES = ['foreign', 'domestic', 'former', 'international_organisation', 'family_or_close_associate', 'unspecified'] as const

async function engagementRecords(ctx: Ctx, engagementId: string) {
  return readEngagementRecords(await ctx.store.riskAssessments.list(ctx.orgId, { subjectType: ENGAGEMENT_SUBJECT, subjectId: engagementSubjectId(engagementId) }), engagementId)
}

async function latestRating(ctx: Ctx, partyId: string): Promise<{ id: string; rating: RiskRating; score: number; at: string; factors: StoredRiskFactor[]; countryList: RiskAssessmentRow['countryList']; createdAt: string } | null> {
  /* Core latestOf: the same latest rating as the queue and the party page, also on a same-millisecond tie (ratings pass). */
  const latest = latestOf(await ctx.store.riskAssessments.list(ctx.orgId, { subjectType: 'party', subjectId: partyId }))
  if (latest === undefined) return null
  return { id: latest.id, rating: latest.rating as RiskRating, score: latest.score, at: latest.createdAt, factors: latest.factors, countryList: latest.countryList ?? null, createdAt: latest.createdAt }
}

async function openMatchCount(ctx: Ctx, partyIds: readonly string[]): Promise<{ possible: number; undecided: number }> {
  const matches = await matchesFor(ctx, partyIds)
  return { possible: matches.length, undecided: (await waitingMatches(ctx, matches)).length }
}

/* List -------------------------------------------------------------------------- */

export interface OfficerEngagementRow {
  engagementId: string
  title: string
  reference: string | null
  serviceId: string
  status: string
  createdAt: string
  client: { partyId: string; name: string; kind: PartyKind } | null
  rating: RiskRating | null
  /** Set when the client's newest rating needs a new assessment because of the high-risk country list (core countryListReassessment); nothing is re-rated meanwhile (country limits review). */
  reassessment: RatingReassessment | null
  redFlags: number
  undecidedMatches: number
  reportsOpen: number
}

/** Every engagement of the organisation, for the officer: status, rating, recorded red flags, undecided matches and open report drafts. */
export async function engagementsForOfficer(ctx: Ctx) {
  await requireOfficerView(ctx)
  const { pack } = await requireEngagementOrg(ctx)
  const rows: OfficerEngagementRow[] = []
  const countriesAt = await countryChangesOnRecord(ctx)
  for (const deal of await engagementsVisible(ctx, pack)) {
    const facts = engagementFacts(deal)
    const client = await clientOf(ctx, deal)
    const partyIds = client === null ? [] : [client.id, ...(await ownersOf(ctx, client.id)).map((owner) => owner.party.id)]
    const reports = await ctx.store.reports.list(storeCaller(ctx), ctx.orgId, { dealId: deal.id })
    const rated = client === null ? null : await latestRating(ctx, client.id)
    const reassessment = rated === null ? null : ratingReassessment(pack, rated, countriesAt)
    rows.push({
      engagementId: facts.engagementId,
      title: facts.title,
      reference: facts.reference,
      serviceId: facts.serviceId,
      status: facts.status,
      createdAt: facts.createdAt,
      client: client === null ? null : { partyId: client.id, name: client.displayName, kind: client.kind },
      rating: rated?.rating ?? null,
      reassessment,
      redFlags: recordedRedFlags(await engagementRecords(ctx, deal.id)).length,
      undecidedMatches: (await openMatchCount(ctx, partyIds)).undecided,
      reportsOpen: reports.filter((report) => report.status !== 'filed').length,
    })
  }
  /* Stale pass: reading writes nothing; the stale event is the daily ratings job's or the officer's new assessment's (recordStaleRatings). */
  return {
    engagements: rows,
    counts: {
      open: rows.filter((row) => row.status === 'open' || row.status === 'on_hold').length,
      flagged: rows.filter((row) => row.redFlags > 0).length,
      matches: rows.reduce((sum, row) => sum + row.undecidedMatches, 0),
      reassess: rows.filter((row) => row.reassessment !== null).length,
    },
  }
}

/* One engagement ------------------------------------------------------------------ */

export const engagementForOfficerInput = z.object({ engagementId: z.string().min(1) })
export type EngagementForOfficerInput = z.input<typeof engagementForOfficerInput>

export interface OfficerPartyCheck {
  partyId: string
  name: string
  kind: PartyKind
  role: string | null
  ownershipPercent: number | null
  isNominee: boolean
  identity: IdentityFact
  screened: boolean
  possibleMatches: number
  undecidedMatches: number
  /** A trust's beneficiaries recorded as a group (ER-058; trusts on every surface pass); null for anyone else or when none is recorded. */
  beneficiaryClass: string | null
  /** Countries pass: the party's country of residence and nationality as recorded (two-letter codes), for the officer to read and correct. */
  residenceCountry: string | null
  nationalityCountry: string | null
}

export interface RouteView {
  reportType: string
  name: string
  description: string
  raisedBy: 'officer_decision' | 'engine_trigger' | 'fiu_request'
  platform: { name: string; text: string; source: SourceView } | null
  deadline: RouteDeadline
  /** Where the deadline is stated. Null when no source gives one. */
  deadlineSource: SourceView | null
  /** Every other period the sources give for the same report. */
  otherDeadlines: { text: string; source: SourceView }[]
  source: SourceView
}

function routeView(route: ReturnType<typeof engagementReportingPath>['officerRaised'][number]): RouteView {
  return {
    reportType: route.reportType,
    name: route.name,
    description: route.description,
    raisedBy: route.raisedBy,
    platform: route.platform === null ? null : { name: route.platform.name, text: route.platform.text, source: sourceView(route.platform.source) },
    deadline: route.deadline,
    deadlineSource: route.deadlineSource === null ? null : sourceView(route.deadlineSource),
    otherDeadlines: route.otherDeadlines.map((item) => ({ text: item.text, source: sourceView(item.source) })),
    source: sourceView(route.source),
  }
}

/** The officer's whole file on one engagement. */
export async function engagementForOfficer(ctx: Ctx, input: EngagementForOfficerInput) {
  await requireOfficerView(ctx)
  const data = parse(engagementForOfficerInput, input)
  const { pack, packId } = await requireEngagementOrg(ctx)
  const deal = await engagementFor(ctx, data.engagementId, pack)
  const facts = engagementFacts(deal)
  const service = engagementService(pack, facts.serviceId)
  if (service === null) throw new UseCaseError('not_found', 'Not found')
  const client = await clientOf(ctx, deal)
  const owners = client === null ? [] : await ownersOf(ctx, client.id)

  const parties: OfficerPartyCheck[] = []
  const describe = async (party: PartyRow, extra: Pick<OfficerPartyCheck, 'role' | 'ownershipPercent' | 'isNominee'>) => {
    const checks = await partyCheckFacts(ctx, party.id)
    const matches = await openMatchCount(ctx, [party.id])
    const beneficiaryClass = party.kind === 'legal_arrangement' ? (party.beneficiaryClass ?? null) : null
    parties.push({ partyId: party.id, name: party.displayName, kind: party.kind, ...extra, ...checks, possibleMatches: matches.possible, undecidedMatches: matches.undecided, beneficiaryClass, residenceCountry: party.residenceCountry ?? null, nationalityCountry: party.nationalityCountry ?? null })
  }
  if (client !== null) await describe(client, { role: null, ownershipPercent: null, isNominee: false })
  for (const owner of owners) await describe(owner.party, { role: owner.role, ownershipPercent: owner.ownershipPercent, isNominee: owner.isNominee })

  const records = await engagementRecords(ctx, deal.id)
  const recorded = recordedRedFlags(records)
  const confirmed = confirmedControls(records)
  const assessment = client === null ? null : await latestRating(ctx, client.id)
  const findEvidence = riskEvidenceFinder(ctx)
  const evidence = assessment === null ? [] : await Promise.all(assessment.factors.map(findEvidence))

  const decisions = (await ctx.store.decisions.list(ctx.orgId, { subjectType: 'deal', subjectId: deal.id }))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map((row) => ({ id: row.id, decision: row.decision, reason: row.reason, by: actorView(row.officerUserId), at: row.createdAt }))
  const proceed = await proceedFacts(ctx, { subjectType: 'deal', deal }, pack)
  const reports = (await ctx.store.reports.list(storeCaller(ctx), ctx.orgId, { dealId: deal.id }))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map((report) => ({ id: report.id, type: report.type, status: report.status, createdAt: report.createdAt, goamlReference: report.goamlReference }))
  const path = engagementReportingPath(pack)

  const subjectIds = new Set([deal.id, ...parties.map((party) => party.partyId)])
  const events = ((await ctx.store.events.list(storeCaller(ctx), ctx.orgId)) as EventRecord[])
    .filter((event) => subjectIds.has(event.subjectId))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : (b.seq ?? 0) - (a.seq ?? 0)))
    .slice(0, 40)
    .map((event) => ({ id: event.hash, at: event.at, actor: actorView(event.actor), summary: event.summary, hash: event.hash, officerOnly: event.officerOnly }))

  return {
    packId,
    sector: pack.colourToken === 'rose' ? ('rose' as const) : ('iris' as const),
    engagement: { ...facts, staff: facts.staffUserId === null ? null : actorView(facts.staffUserId) },
    service: { id: service.id, text: service.text, source: sourceView(service.source) },
    controls: engagementControls(pack, service.id).map((control) => {
      const done = confirmed.get(control.id) ?? null
      return {
        id: control.id,
        kind: control.kind,
        strength: control.strength,
        text: control.text,
        source: sourceView(control.source),
        confirmed: done === null ? null : { note: done.note, by: actorView(done.recordedBy), at: done.at },
      }
    }),
    parties,
    risk: {
      assessment:
        assessment === null
          ? null
          : {
              rating: assessment.rating,
              score: assessment.score,
              at: assessment.at,
              reasons: assessment.factors.map((factor, index) => ({
                factorId: String(factor['factorId'] ?? ''),
                /* The one record the factor rests on (core riskEvidenceOf); null links to the factor row. */
                evidence: evidence[index] ?? null,
                reason: factor.reason,
                weight: factor.weight,
                officerOnly: factor['visibility'] === 'officer_only',
                source: storedSourceView(factor['source']),
              })),
              /* The country list beside a country reason, and a rating the list has moved past (country limits pass). */
              ...ratingCountryNotes(pack, assessment, assessment.factors, await countryChangesOnRecord(ctx)),
            },
      factors: pack.riskFactors.map((factor) => ({
        id: factor.id,
        category: factor.category,
        reason: factor.reason,
        weight: factor.weight,
        officerOnly: factor.visibility === 'officer_only',
        floor: factor.minimumRating?.rating ?? null,
        source: sourceView(factor.source),
      })),
      observations: engagementObservations(pack).map((item) => ({ code: item.code, reason: item.reason })),
    },
    redFlags: {
      groups: engagementRedFlags(pack).map((group) => ({
        category: group.category,
        group: group.group,
        flags: group.flags.map((flag) => ({ id: flag.id, text: flag.text, source: sourceView(flag.source) })),
      })),
      recorded: recorded.map((item) => {
        const flag = packRedFlag(pack, item.flagId)
        return {
          flagId: item.flagId,
          text: flag?.text ?? item.flagId,
          group: flag?.group ?? '',
          source: flag ? sourceView(flag.source) : null,
          entries: item.entries.map((entry) => ({ id: entry.id, note: entry.note, by: actorView(entry.recordedBy), at: entry.at })),
        }
      }),
    },
    decisions,
    proceed: { officerMayChoose: proceed.options.officerMayChoose, blockers: proceed.options.blockers.map((blocker) => blocker.text), rating: proceed.rating },
    reporting: {
      officerRaised: path.officerRaised.map(routeView),
      fromChecks: path.fromChecks.map(routeView),
      carveOut:
        path.carveOut === null
          ? null
          : { openQuestion: path.carveOut.openQuestion, statements: path.carveOut.statements.map((item) => ({ id: item.id, kind: item.kind, text: item.text, source: sourceView(item.source) })) },
      reports,
    },
    events,
    canDecide: await mayDecide(ctx),
    canPrepare: mayPrepare(ctx),
  }
}

export type OfficerEngagementView = Awaited<ReturnType<typeof engagementForOfficer>>
export type EngagementActor = ActorView

/* The officer's entries ------------------------------------------------------------- */

async function packVersionFor(pack: SectorPack): Promise<string> {
  return pack.version
}

export const recordEngagementRedFlagInput = z.object({
  engagementId: z.string().min(1),
  /** A red flag of the organisation's pack. Any other id is refused. */
  flagId: z.string().min(1),
  /** What the officer saw, in their own words. */
  note: z.string().trim().min(1).max(4000),
})
export type RecordEngagementRedFlagInput = z.input<typeof recordEngagementRedFlagInput>

/**
 * "Record red flag": the named officer records one of the pack's red flags on
 * an engagement, with what they saw. A red flag is not proof. It is kept for
 * the officer only: staff, the client and anyone outside compliance never
 * learn it exists, and their answers do not change.
 */
export async function recordEngagementRedFlag(ctx: Ctx, input: RecordEngagementRedFlagInput) {
  const officer = await requireNamedOfficer(ctx)
  const data = parse(recordEngagementRedFlagInput, input)
  const { pack } = await requireEngagementOrg(ctx)
  const deal = await engagementFor(ctx, data.engagementId, pack)
  const flag = packRedFlag(pack, data.flagId)
  if (flag === null) throw new UseCaseError('invalid_input', 'Choose one of the red flags of your sector', ['flagId'])
  /* The record and its event are one write. */
  const { row } = await ctx.system.atomically(async () => {
    const row = await ctx.store.riskAssessments.append(
      ctx.orgId,
      engagementRecordRow({ type: 'engagement.red_flag', engagementId: deal.id, flagId: flag.id, note: data.note, recordedBy: officer.userId, at: ctx.now.toISOString() }, await packVersionFor(pack)),
    )
    await emit(ctx, {
      subjectType: ENGAGEMENT_SUBJECT,
      subjectId: deal.id,
      kind: 'engagement.red_flag_recorded',
      summary: 'Red flag recorded',
      payload: { recordId: row.id, flagId: flag.id },
      officerOnly: true,
    })
    return { row }
  })
  return { recordId: row.id }
}

export const confirmEngagementControlInput = z.object({
  engagementId: z.string().min(1),
  controlId: z.string().min(1),
  note: z.string().trim().min(1).max(4000),
})
export type ConfirmEngagementControlInput = z.input<typeof confirmEngagementControlInput>

/**
 * "Confirm control": the named officer records that a control the pack sets
 * for this service is in place, and how they know. The engine cannot see
 * these (open questions 38 and 47), so the officer's word is the record.
 */
export async function confirmEngagementControl(ctx: Ctx, input: ConfirmEngagementControlInput) {
  const officer = await requireNamedOfficer(ctx)
  const data = parse(confirmEngagementControlInput, input)
  const { pack } = await requireEngagementOrg(ctx)
  const deal = await engagementFor(ctx, data.engagementId, pack)
  const control = engagementControls(pack, deal.unit ?? '').find((item) => item.id === data.controlId)
  if (control === undefined) throw new UseCaseError('invalid_input', 'Choose one of the controls of this service', ['controlId'])
  /* The record and its event are one write. */
  const { row } = await ctx.system.atomically(async () => {
    const row = await ctx.store.riskAssessments.append(
      ctx.orgId,
      engagementRecordRow({ type: 'engagement.control', engagementId: deal.id, controlId: control.id, note: data.note, recordedBy: officer.userId, at: ctx.now.toISOString() }, await packVersionFor(pack)),
    )
    await emit(ctx, {
      subjectType: ENGAGEMENT_SUBJECT,
      subjectId: deal.id,
      kind: 'engagement.control_confirmed',
      summary: 'Control confirmed',
      payload: { recordId: row.id, controlId: control.id },
      officerOnly: true,
    })
    return { row }
  })
  return { recordId: row.id }
}

export const assessEngagementRiskInput = z.object({
  engagementId: z.string().min(1),
  /** Facts the officer records because data alone cannot show them: codes the pack's risk factors read. */
  observations: z.array(z.string().min(1)).max(40).default([]),
  pep: z.enum(PEP_CATEGORIES).nullable().default(null),
  onboardingChannel: z.enum(['face_to_face', 'non_face_to_face']).nullable().default(null),
})
export type AssessEngagementRiskInput = z.input<typeof assessEngagementRiskInput>

/**
 * "Assess risk": the engine scores the client from the record, what the
 * officer ticks, and every red flag recorded on the engagement. A rating is a
 * recommendation, not a decision. The client's row carries only the rating
 * that is safe for everyone (assessmentVisibleToAll): a red flag never moves
 * it, because the pack keeps that factor officer-only.
 */
export async function assessEngagementRisk(ctx: Ctx, input: AssessEngagementRiskInput) {
  await requireOfficerHere(ctx)
  const data = parse(assessEngagementRiskInput, input)
  const { pack } = await requireEngagementOrg(ctx)
  const deal = await engagementFor(ctx, data.engagementId, pack)
  const client = await clientOf(ctx, deal)
  if (client === null) throw new UseCaseError('not_found', 'Not found')
  const known = new Set(engagementObservations(pack).map((item) => item.code))
  const unknown = data.observations.filter((code) => !known.has(code))
  if (unknown.length > 0) throw new UseCaseError('invalid_input', 'Choose observations your sector reads', ['observations'])

  const graph = await partyGraph(ctx, client.id)
  const root = graph.parties.find((node) => node.id === client.id)
  if (root && data.pep !== null) root.pep = { category: data.pep }
  if (root && data.onboardingChannel !== null) root.onboardingChannel = data.onboardingChannel
  const sanctionsDecisions = (await matchesFor(ctx, graph.parties.map((node) => node.id))).map(sanctionsDecision)
  const reports = await ctx.store.reports.list(storeCaller(ctx), ctx.orgId, { partyId: client.id })
  const suspicion = reports.filter((report) => report.type === 'STR' || report.type === 'SAR')
  const recorded = recordedRedFlags(await engagementRecords(ctx, deal.id))

  const assessment = assessRisk(
    {
      subjectType: 'party',
      subjectId: client.id,
      parties: [graph],
      payments: [],
      observations: data.observations.map((code) => ({ code: code as never, evidenceRefs: [`deal:${deal.id}`] })),
      redFlags: recorded.map((item) => ({ flagId: item.flagId, evidenceRefs: item.entries.map((entry) => `record:${entry.id}`) })),
      sanctionsDecisions,
      ...(suspicion.length > 0 ? { suspicionReported: { evidenceRefs: suspicion.map((report) => `report:${report.id}`) } } : {}),
      /* The one list every assessment and the reports read (_countries.ts; country pass). */
      ...riskCountries(pack),
    },
    pack,
  )
  const factors: StoredRiskFactor[] = assessment.reasons.map((reason) => ({
    factorId: reason.factorId,
    weight: reason.weight,
    reason: reason.reason,
    evidenceEventId: null,
    evidenceRefs: reason.evidenceRefs,
    visibility: reason.visibility,
    source: reason.source,
  }))
  /* The assessment, the client's rating and the event are one write, with the stale event before them. */
  await ctx.system.atomically(async () => {
    /* Stale pass: the rating this replaces, if it went stale, goes on the officer-only record first, in this same write (shares leftovers pass; recordStaleBeforeReassessing; the daily ratings job writes the rest). */
    await recordStaleBeforeReassessing(ctx, pack, client.id)
    const row = await ctx.store.riskAssessments.append(ctx.orgId, {
      subjectType: 'party',
      subjectId: client.id,
      score: assessment.score,
      rating: assessment.rating,
      factors,
      engineVersion: assessment.engineVersion,
      packVersion: assessment.packVersion,
      /* The list this rating read, so a later list asks for a new assessment (country limits pass). */
      countryList: countryListStampFor(pack),
    })
    await ctx.store.parties.update(ctx.orgId, client.id, { riskRating: assessmentVisibleToAll(assessment).rating })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: client.id,
      kind: 'risk.assessed',
      summary: `Risk assessed: ${assessment.rating}`,
      payload: { riskAssessmentId: row.id, score: assessment.score, rating: assessment.rating, factorIds: factors.map((factor) => factor.factorId) },
      officerOnly: true,
    })
  })
  return { rating: assessment.rating, score: assessment.score }
}
