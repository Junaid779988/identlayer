/**
 * A match call names the list entry its officer read (`listEntryHash`,
 * required since the leftovers pass, 11 December 2026). Tests that make a
 * call open the review first, as the officer does on the console, and send
 * the hash it shows. Tests whose caller is refused before the entry is read
 * (wrong role, wrong organisation) send `UNREAD_ENTRY`, which no list entry
 * has: the refusal they test comes first.
 */
import { matchForReview, type Ctx } from '../server/usecases'

export const UNREAD_ENTRY = '0'.repeat(64)

export async function readEntry<T extends { partyId: string; listEntryReference: string }>(ctx: Ctx, input: T): Promise<T & { listEntryHash: string }> {
  const review = await matchForReview(ctx, { partyId: input.partyId, listEntryReference: input.listEntryReference })
  return { ...input, listEntryHash: review.listEntryHash }
}
