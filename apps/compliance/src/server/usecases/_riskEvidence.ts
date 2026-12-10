/**
 * The record behind each stored risk factor, for the officer's risk meter
 * (brief 6.7: "the top three reasons in plain words, each linking to its
 * evidence").
 *
 * Core `riskEvidenceOf` reads the factor's own evidence references, the ones
 * the engine wrote from the facts it scored. This module only finds that
 * record in the store so a page can link to it: the payment (and its deal),
 * the screening match, the party whose answers gave the reason, the
 * ownership link, the recorded entry, the report or the event. A reference
 * that names no single record, or one that cannot be found, gives null, and
 * the page links to the factor row instead.
 *
 * Officers only: the callers check `requireOfficerView` (or the dealer and
 * provider officer gates) first. A report link is never built for anyone else.
 */
import { readEngagementRecords, riskEvidenceOf, type EventRecord, type StoredRiskFactor } from '@identlayer/core'
import { storeCaller, type Ctx } from './_ctx'
import { matchesFor } from './_facts'

export type RiskEvidenceView =
  | { kind: 'payment'; paymentId: string; dealId: string }
  | { kind: 'screening'; partyId: string; listEntryReference: string }
  | { kind: 'answer'; partyId: string }
  | { kind: 'ownership'; linkId: string }
  | { kind: 'record'; entryId: string; engagementId: string }
  | { kind: 'report'; reportId: string }
  | { kind: 'event'; hash: string; subjectId: string }

/** The evidence references kept on a stored factor (assessPartyRisk, assessDealerRisk, assessEngagementRisk). */
export function storedEvidenceRefs(factor: StoredRiskFactor): string[] {
  const refs = factor['evidenceRefs']
  return Array.isArray(refs) ? refs.filter((ref): ref is string => typeof ref === 'string') : []
}

const UNDECIDED = 'undecided:'

/**
 * Returns a function that finds the record behind one stored factor. Events
 * are read once, and only when a factor points at one.
 */
export function riskEvidenceFinder(ctx: Ctx): (factor: StoredRiskFactor) => Promise<RiskEvidenceView | null> {
  let events: Promise<EventRecord[]> | null = null
  const allEvents = () => (events ??= ctx.store.events.list(storeCaller(ctx), ctx.orgId) as Promise<EventRecord[]>)
  return async (factor) => {
    const evidence = riskEvidenceOf(storedEvidenceRefs(factor))
    if (evidence === null) return null
    switch (evidence.kind) {
      case 'payment': {
        const payment = await ctx.store.payments.get(ctx.orgId, evidence.id)
        return payment === null ? null : { kind: 'payment', paymentId: payment.id, dealId: payment.dealId }
      }
      case 'screening': {
        /* An open match has no decision row yet: _facts.sanctionsDecision writes `undecided:<partyId>:<listEntryRef>`. */
        if (evidence.id.startsWith(UNDECIDED)) {
          const rest = evidence.id.slice(UNDECIDED.length)
          const colon = rest.indexOf(':')
          if (colon <= 0 || colon === rest.length - 1) return null
          const partyId = rest.slice(0, colon)
          const listEntryReference = rest.slice(colon + 1)
          /* The reference is text (an officer's observation can carry any): link only to a match this organisation holds for that party. */
          const open = await matchesFor(ctx, [partyId])
          return open.some((match) => match.partyId === partyId && match.match.listEntryRef === listEntryReference) ? { kind: 'screening', partyId, listEntryReference } : null
        }
        const decision = await ctx.store.matchDecisions.get(ctx.orgId, evidence.id)
        return decision === null ? null : { kind: 'screening', partyId: decision.partyId, listEntryReference: decision.listEntryReference }
      }
      case 'answer': {
        const party = await ctx.store.parties.get(ctx.orgId, evidence.id)
        return party === null ? null : { kind: 'answer', partyId: party.id }
      }
      case 'ownership': {
        const link = await ctx.store.partyLinks.get(ctx.orgId, evidence.id)
        return link === null ? null : { kind: 'ownership', linkId: link.id }
      }
      case 'record': {
        /*
         * A recorded entry: a red flag an officer recorded on an engagement (engagementReview.ts writes `record:<row id>`).
         * The reference is text (an officer's observation can carry any), so it links only to such an entry this
         * organisation holds, read here once for every page that renders the meter (words pass; it was checked on the
         * provider page only).
         */
        const row = await ctx.store.riskAssessments.get(ctx.orgId, evidence.id)
        const entry = row === null ? undefined : readEngagementRecords([row])[0]
        return entry === undefined || entry.record.type !== 'engagement.red_flag' ? null : { kind: 'record', entryId: entry.id, engagementId: entry.record.engagementId }
      }
      case 'report': {
        /* Read through the caller's store: a report this organisation does not hold, or one the reader may not see, gives null (the factor row). */
        const report = await ctx.store.reports.get(storeCaller(ctx), ctx.orgId, evidence.id).catch(() => null)
        return report === null ? null : { kind: 'report', reportId: report.id }
      }
      case 'event': {
        const event = (await allEvents()).find((row) => row.hash === evidence.id)
        return event === undefined || typeof event.hash !== 'string' ? null : { kind: 'event', hash: event.hash, subjectId: event.subjectId }
      }
    }
  }
}
