import { matchDraftTriggerKey, requiredReports, type DealFile } from '@identlayer/core'
import { z } from 'zod'
import { emit, notFound, packFor, parse, requireNamedOfficer, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { dealFile, matchesFor, sanctionsDecision } from './_facts'
import { WORDS } from './_words'
import { draftSpec } from './_reports'
import { dealReportParties, reportContextFor, reportParty } from './_countries'

export const recordMatchDecisionInput = z.object({
  partyId: z.string().min(1),
  listEntryReference: z.string().min(1),
  decision: z.enum(['false_positive', 'partial', 'confirmed']),
  /** The officer's written reason. Required for every call. */
  reason: z.string().trim().min(1).max(4000),
  /** The deal the party is on, so any report the call leads to is filed with it. */
  dealId: z.string().min(1).nullable().default(null),
  /**
   * The hash of the list entry the officer read on the review (MatchReview
   * `listEntryHash`). When it is not the entry the latest screening holds,
   * the entry changed after the page was opened and the call is refused
   * (`conflict`): a call is kept with the entry it was made on, so it must
   * be the one the officer saw (review of the calls pass, 11 December 2026).
   * Required since the leftovers pass (11 December 2026): before, a call
   * sent without it (the seed, scripts) took whatever entry the latest
   * screening held, so nothing showed the caller had read that entry. The
   * console and desk review send the hash they drew; the seed, the fixture
   * scripts and the tests read it through `matchForReview` first, as an
   * officer opening the review does. Calls already on record are not
   * rewritten (append-only); how one that kept no hash reads is decided by
   * the one reading of a call's standing in core (screening.ts).
   */
  listEntryHash: z.string().regex(/^[0-9a-f]{64}$/),
})
export type RecordMatchDecisionInput = z.input<typeof recordMatchDecisionInput>

/**
 * An officer's call on one possible match. It is stored against the party and
 * the list entry, not against one screening run, so it still stands when the
 * party is screened again. A changed call is a new row.
 *
 * A partial or confirmed call makes the engine return the pack's sanctions
 * reports, and a draft is created for each with the pack's deadline. Whether
 * a day count is confirmed by a source is the pack's answer, copied onto the
 * draft as `deadlineConfirmed`. Nothing here decides it.
 */
export async function recordMatchDecision(ctx: Ctx, input: RecordMatchDecisionInput) {
  const officer = await requireNamedOfficer(ctx)
  const data = parse(recordMatchDecisionInput, input)
  const party = await ctx.store.parties.get(ctx.orgId, data.partyId)
  if (party === null) throw notFound()
  const open = (await matchesFor(ctx, [party.id])).find((item) => item.match.listEntryRef === data.listEntryReference)
  if (open === undefined) throw notFound()
  if (data.listEntryHash !== open.match.listEntryHash) throw new UseCaseError('conflict', WORDS.matchCalls.entryChanged)

  /* The match decision, the report drafts it calls for and their events are one write. */
  const { row, reportIds } = await ctx.system.atomically(async () => {
    const row = await ctx.store.matchDecisions.append(ctx.orgId, {
      partyId: party.id,
      listEntryReference: data.listEntryReference,
      screeningId: open.screeningId,
      decision: data.decision,
      reason: data.reason,
      decidedBy: officer.userId,
      decidedAt: ctx.now.toISOString(),
      listEntryHash: open.match.listEntryHash,
    })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'match.decision_recorded',
      summary:
        data.decision === 'false_positive'
          ? 'Match decision recorded: false positive'
          : data.decision === 'partial'
            ? 'Match decision recorded: partial match'
            : 'Match decision recorded: confirmed match',
      payload: { matchDecisionId: row.id, listEntryReference: data.listEntryReference, decision: data.decision },
      officerOnly: true,
    })

    const reportIds: string[] = []
    if (data.decision !== 'false_positive') {
      const pack = await packFor(ctx)
      const deal = data.dealId === null ? null : await ctx.store.deals.get(ctx.orgId, data.dealId)
      if (data.dealId !== null && deal === null) throw notFound()
      /* The engine wants a deal. With none, an empty one stands in: only the decision can raise a report from it. */
      const file: DealFile = deal ? await dealFile(ctx, deal) : { id: `party:${party.id}`, type: 'sale', tenure: 'other', payments: [] }
      const required = requiredReports(
        file,
        [sanctionsDecision({ ...open, decision: row })],
        pack,
        reportContextFor(pack, deal ? await dealReportParties(ctx, deal.id) : [reportParty(party)]),
      )
      for (const report of required.reports) {
        if (!report.triggers.some((trigger) => trigger.decisionIds.includes(row.id))) continue
        const spec = draftSpec(report, { dealId: deal?.id ?? null, partyId: party.id }, { sanctionsActions: required.sanctionsActions, matchDecisionId: row.id })
        /*
         * One draft per trigger (writes pass): the same call on the same
         * entry version keeps the draft already on record. Two identical
         * calls sent at once are put in order by the database's decider lock
         * (the match decision above takes it, 20261211121500_every_decider_write.sql)
         * and by the local store's transactions, so the second reads the
         * first's draft here; reports_one_per_trigger refuses a second row
         * in either store if anything got past this.
         */
        const triggerKey = matchDraftTriggerKey({ reportType: spec.type, partyId: party.id, dealId: spec.dealId, listEntryReference: data.listEntryReference, listEntryHash: open.match.listEntryHash, decision: data.decision })
        const [existing] = await ctx.store.reports.list(storeCaller(ctx), ctx.orgId, { triggerKey })
        if (existing !== undefined) {
          reportIds.push(existing.id)
          continue
        }
        const created = await ctx.store.reports.insert(storeCaller(ctx), ctx.orgId, {
          triggerKey,
          type: spec.type,
          dealId: spec.dealId,
          partyId: spec.partyId,
          status: 'draft',
          triggerRuleId: spec.triggerRuleId,
          dueAt: spec.dueAt,
          holdUntil: null,
          goamlReference: null,
          filedBy: null,
          filedAt: null,
          payload: spec.payload,
        })
        reportIds.push(created.id)
        await emit(ctx, {
          subjectType: 'report',
          subjectId: created.id,
          kind: 'report.draft_created',
          summary: `${spec.type} draft created from a match decision`,
          payload: spec,
          officerOnly: true,
        })
      }
    }
    return { row, reportIds }
  })
  return { matchDecision: row, reportIds }
}
