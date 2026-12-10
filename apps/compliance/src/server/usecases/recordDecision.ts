import { CLEARED_DECISION_SUMMARY } from '@identlayer/core'
import { z } from 'zod'
import { emit, notFound, packFor, parse, requireNamedOfficer, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { proceedFacts } from './_facts'
import { retentionDay, writeRetentionEvent } from './recomputeRetention'

export const recordDecisionInput = z.object({
  subjectType: z.enum(['deal', 'party']),
  subjectId: z.string().min(1),
  decision: z.enum(['proceed', 'proceed_after_enhanced_checks', 'decline', 'exit_relationship', 'hold']),
  /** The officer's written reason. Required. */
  reason: z.string().trim().min(1).max(8000),
})
export type RecordDecisionInput = z.input<typeof recordDecisionInput>

/**
 * A named officer or deputy officer records a decision. Nothing else in the
 * platform can.
 *
 * A decision to proceed is refused while canProceed() returns a blocker, and
 * the error lists the blockers in the engine's words. Declining and exiting
 * the relationship are always open to the officer, and so is a hold: it
 * clears and declines nothing, keeps the subject with the officer, and puts
 * the reason on record. The store checks the
 * officer's role against its own membership rows a second time.
 */
export async function recordDecision(ctx: Ctx, input: RecordDecisionInput) {
  await requireNamedOfficer(ctx)
  const data = parse(recordDecisionInput, input)
  const pack = await packFor(ctx)
  const deal = data.subjectType === 'deal' ? await ctx.store.deals.get(ctx.orgId, data.subjectId) : null
  const party = data.subjectType === 'party' ? await ctx.store.parties.get(ctx.orgId, data.subjectId) : null
  if (deal === null && party === null) throw notFound()

  const facts = await proceedFacts(ctx, deal ? { subjectType: 'deal', deal } : { subjectType: 'party', partyId: data.subjectId }, pack)
  if (data.decision !== 'hold' && !facts.options.officerMayChoose.includes(data.decision)) {
    if (facts.options.blockers.length > 0) {
      throw new UseCaseError(
        'blocked',
        'This cannot proceed yet',
        facts.options.blockers.map((blocker) => blocker.text),
      )
    }
    throw new UseCaseError('blocked', 'This decision is not open for this rating', [
      facts.rating === 'high'
        ? 'The rating is high, so the decision to record is "proceed after enhanced checks".'
        : 'The rating is not high, so the decision to record is "proceed".',
    ])
  }

  /* The decision, the new status and the event are one write. */
  return ctx.system.atomically(async () => {
    const row = await ctx.store.decisions.append(storeCaller(ctx), ctx.orgId, {
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      decision: data.decision,
      reason: data.reason,
    })
    if (data.decision === 'hold') {
      if (deal) await ctx.store.deals.update(ctx.orgId, deal.id, { status: 'on_hold' })
      if (party) await ctx.store.parties.update(ctx.orgId, party.id, { status: 'on_hold' })
      /* A hold is the officer's own working state. People outside compliance keep seeing "With compliance". */
      await emit(ctx, {
        subjectType: data.subjectType,
        subjectId: data.subjectId,
        kind: 'decision.hold_recorded',
        summary: 'Decision recorded: on hold',
        payload: { decisionId: row.id, decision: data.decision },
        officerOnly: true,
      })
      return { decision: row }
    }
    const outcome = data.decision === 'proceed' || data.decision === 'proceed_after_enhanced_checks' ? 'cleared' : 'declined'
    if (deal) await ctx.store.deals.update(ctx.orgId, deal.id, { status: outcome })
    if (party) await ctx.store.parties.update(ctx.orgId, party.id, { status: outcome })
    /*
     * Declining and exiting end the relationship on the day of the decision,
     * one of the events the pack's retention period runs from
     * (relationship_ended; ER-100 for real estate). The date moves again if a
     * later event is recorded.
     */
    if (data.decision === 'decline' || data.decision === 'exit_relationship') {
      await writeRetentionEvent(ctx, { subjectType: data.subjectType, subjectId: data.subjectId, kind: 'relationship_ended', occurredOn: retentionDay(ctx) })
    }
    /* Everyone on the deal may see that a decision exists and which way it went. The kind and the reason stay with officers. */
    await emit(ctx, {
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      kind: 'decision.recorded',
      summary: outcome === 'cleared' ? CLEARED_DECISION_SUMMARY : 'Decision recorded: declined',
      payload: { decisionId: row.id, decision: data.decision },
    })
    return { decision: row }
  })
}
