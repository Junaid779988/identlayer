import { assessmentVisibleToAll, assessRisk, type EventRecord, type ObservationCode, type StoredRiskFactor } from '@identlayer/core'
import { z } from 'zod'
import { emit, notFound, packFor, parse, requireOfficer, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { WORDS } from './_words'
import { partyObservations } from './packPartyOffer'
import { matchesFor, partyGraph, paymentInput, sanctionsDecision } from './_facts'
import { countryListStampFor, recordStaleBeforeReassessing, riskCountries } from './_countries'

const PEP_CATEGORIES = ['foreign', 'domestic', 'former', 'international_organisation', 'family_or_close_associate', 'unspecified'] as const

export const assessPartyRiskInput = z.object({
  partyId: z.string().min(1),
  /** The deal whose payments count towards the rating. */
  dealId: z.string().min(1).nullable().default(null),
  /** Facts a person records because data alone cannot show them. Each may point at evidence events. */
  /* Desk pass: any code the organisation's sector pack reads (core engagementObservations); checked against the pack below, as assessEngagementRisk does. For real estate that is the same eight codes as before. */
  observations: z.array(z.object({ code: z.string().min(1).max(80), evidenceEventIds: z.array(z.string()).default([]) })).max(40).default([]),
  redFlags: z.array(z.object({ flagId: z.string().min(1), evidenceEventIds: z.array(z.string()).default([]) })).default([]),
  pep: z.enum(PEP_CATEGORIES).nullable().default(null),
  onboardingChannel: z.enum(['face_to_face', 'non_face_to_face']).nullable().default(null),
})
export type AssessPartyRiskInput = z.input<typeof assessPartyRiskInput>

/**
 * Score a party with the engine and store the assessment: the score, the
 * rating, and every factor with its weight, its reason and the event that
 * evidences it. A rating is a recommendation to the officer, not a decision.
 *
 * Only an officer runs this, because the full picture includes possible
 * sanctions matches. The party row carries the rating that is safe for
 * everyone to see (assessmentVisibleToAll). The full assessment stays in
 * risk_assessments, which other roles cannot read.
 */
export async function assessPartyRisk(ctx: Ctx, input: AssessPartyRiskInput) {
  requireOfficer(ctx)
  const data = parse(assessPartyRiskInput, input)
  const party = await ctx.store.parties.get(ctx.orgId, data.partyId)
  if (party === null) throw notFound()
  const pack = await packFor(ctx)
  const known = new Set<string>((await partyObservations(ctx, pack, party.id)).map((item) => item.code))
  if (data.observations.some((item) => !known.has(item.code))) throw new UseCaseError('invalid_input', WORDS.shared.observationUnknown, ['observations'])

  const graph = await partyGraph(ctx, party.id)
  const root = graph.parties.find((node) => node.id === party.id)
  if (root && data.pep !== null) root.pep = { category: data.pep }
  if (root && data.onboardingChannel !== null) root.onboardingChannel = data.onboardingChannel
  const payments = data.dealId === null ? [] : (await ctx.store.payments.list(ctx.orgId, { dealId: data.dealId })).map(paymentInput)
  const partyIds = graph.parties.map((node) => node.id)
  const sanctionsDecisions = (await matchesFor(ctx, partyIds)).map(sanctionsDecision)
  const reports = await ctx.store.reports.list(storeCaller(ctx), ctx.orgId, { partyId: party.id })
  const suspicion = reports.filter((report) => report.type === 'STR' || report.type === 'SAR')

  const assessment = assessRisk(
    {
      subjectType: 'party',
      subjectId: party.id,
      parties: [graph],
      payments,
      observations: data.observations.map((item) => ({ code: item.code as ObservationCode, evidenceRefs: item.evidenceEventIds })),
      redFlags: data.redFlags.map((item) => ({ flagId: item.flagId, evidenceRefs: item.evidenceEventIds })),
      sanctionsDecisions,
      ...(suspicion.length > 0 ? { suspicionReported: { evidenceRefs: suspicion.map((report) => `report:${report.id}`) } } : {}),
      /* The one list every assessment and the reports read (_countries.ts; country pass). */
      ...riskCountries(pack),
    },
    pack,
  )

  /* Point each factor at the newest event about the thing that evidences it. */
  const events = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId)) as EventRecord[]
  const eventFor = (ref: string): string | null => {
    if (events.some((event) => event.hash === ref)) return ref
    const id = ref.includes(':') ? ref.slice(ref.indexOf(':') + 1) : ref
    const about = events.filter((event) => event.subjectId === id && typeof event.hash === 'string')
    return about[about.length - 1]?.hash ?? null
  }
  const factors: StoredRiskFactor[] = assessment.reasons.map((reason) => ({
    factorId: reason.factorId,
    weight: reason.weight,
    reason: reason.reason,
    evidenceEventId: reason.evidenceRefs.map(eventFor).find((hash) => hash !== null) ?? null,
    evidenceRefs: reason.evidenceRefs,
    visibility: reason.visibility,
    source: reason.source,
  }))

  /* The assessment, the party's rating and the event are one write, with the stale event before them. */
  const { row } = await ctx.system.atomically(async () => {
    /* Stale pass: the rating this replaces, if it went stale, goes on the officer-only record first, in this same write (shares leftovers pass; recordStaleBeforeReassessing; the daily ratings job writes the rest). */
    await recordStaleBeforeReassessing(ctx, pack, party.id)
    const row = await ctx.store.riskAssessments.append(ctx.orgId, {
      subjectType: 'party',
      subjectId: party.id,
      score: assessment.score,
      rating: assessment.rating,
      factors,
      engineVersion: assessment.engineVersion,
      packVersion: assessment.packVersion,
      /* The list this rating read, so a later list asks for a new assessment (country limits pass). */
      countryList: countryListStampFor(pack),
    })
    await ctx.store.parties.update(ctx.orgId, party.id, { riskRating: assessmentVisibleToAll(assessment).rating })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'risk.assessed',
      summary: `Risk assessed: ${assessment.rating}`,
      payload: { riskAssessmentId: row.id, score: assessment.score, rating: assessment.rating, factorIds: factors.map((factor) => factor.factorId) },
      officerOnly: true,
    })
    return { row }
  })
  return { riskAssessment: row, rating: assessment.rating, score: assessment.score, gaps: assessment.gaps, floors: assessment.floors }
}
