/**
 * Who may decide for an organisation now, read from the store for core's
 * `decidersOf` (packages/core/src/platform/deciders.ts, where the rule and
 * its sources are written out). Officers pass, 11 December 2026.
 *
 * One reading for every system path that asks who the officer is: deadline
 * reminders and the owner link reader (officersOf, jobs/run.ts), the report
 * drafts' writer, consent, withdrawn shares and owner link records
 * (officerReader, system.ts), and through them the companyStructureChanged
 * webhook's gate (officerExists, context.ts) and the first officer hook. The
 * decision gate itself (requireNamedOfficer, usecases/_ctx.ts) asks the same
 * rule about the one person asking.
 *
 * Read on the store it is given: the server's own store for the system
 * paths, which may read every organisation's memberships, desk assignments
 * and officer approvals.
 */
import { decidersOf, readDeciderFacts, type Decider, type DeciderFacts, type Store } from '@identlayer/core'

/** Core readDeciderFacts (packages/core/src/platform/deciders.ts), shared with the caller-scoped store since the writes pass. */
export async function deciderFacts(store: Store, orgId: string): Promise<DeciderFacts | null> {
  return readDeciderFacts(store, orgId)
}

/** Everyone who may decide for the organisation now, the person the accepted approval names first. Empty for an unknown organisation. */
export async function decidersFor(store: Store, orgId: string): Promise<Decider[]> {
  const facts = await deciderFacts(store, orgId)
  return facts === null ? [] : decidersOf(facts)
}
