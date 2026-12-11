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
import { decidersOf, officerApprovalState, type Decider, type DeciderFacts, type Store } from '@identlayer/core'

export async function deciderFacts(store: Store, orgId: string): Promise<DeciderFacts | null> {
  const org = await store.organisations.get(orgId)
  if (org === null) return null
  const members = (await store.memberships.list(orgId)).map((row) => ({ userId: row.userId, role: row.role }))
  const desk: Array<DeciderFacts['desk'][number]> = []
  /* Every desk's assignments for this client, named or not: one whose holder is no longer an officer at the desk must not hide one who is. */
  for (const other of await store.organisations.list({ type: 'managed_service' })) {
    for (const assignment of await store.managedAssignments.list(other.id, { clientOrgId: orgId })) {
      for (const membership of await store.memberships.list(other.id, { userId: assignment.userId })) {
        desk.push({ deskOrgId: other.id, userId: assignment.userId, deskRole: membership.role, namedAsOfficer: assignment.namedAsOfficer })
      }
    }
  }
  const approval = officerApprovalState(await store.officerApprovals.list(orgId))
  return { orgId, orgType: org.type, members, desk, approval }
}

/** Everyone who may decide for the organisation now, the person the accepted approval names first. Empty for an unknown organisation. */
export async function decidersFor(store: Store, orgId: string): Promise<Decider[]> {
  const facts = await deciderFacts(store, orgId)
  return facts === null ? [] : decidersOf(facts)
}
