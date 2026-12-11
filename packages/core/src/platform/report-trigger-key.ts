/**
 * The fact a report draft is made for, as a key: one draft per key in an
 * organisation (writes pass, 11 December 2026). Two identical match calls
 * sent at once each made a draft; the database's unique index
 * reports_one_per_trigger (20261211121500_every_decider_write.sql) and the
 * local store's check keep one, and recordMatchDecision reuses the draft a
 * key already has.
 *
 * A match call raises a draft for one report type about one party, one list
 * entry as it read when the call was made (its hash), one call (partial or
 * confirmed) and the deal named, if any. The same call on the same entry
 * version raises the same draft, whether sent twice at once or again later.
 * Whether a call made again after a different call in between (partial,
 * then false positive, then partial) needs a second report is not settled by
 * the sources read: question 324 in docs/OPEN_QUESTIONS.md. Until it is
 * answered the draft on record stands for it.
 */
import { hashCanonical } from './hash'

export interface MatchDraftTrigger {
  reportType: string
  partyId: string
  dealId: string | null
  listEntryReference: string
  listEntryHash: string | null
  decision: string
}

/** `match:` and the canonical hash of the trigger's fields: fixed length, no personal data in the clear. */
export function matchDraftTriggerKey(trigger: MatchDraftTrigger): string {
  return `match:${hashCanonical({
    reportType: trigger.reportType,
    partyId: trigger.partyId,
    dealId: trigger.dealId,
    listEntryReference: trigger.listEntryReference,
    listEntryHash: trigger.listEntryHash,
    decision: trigger.decision,
  })}`
}
