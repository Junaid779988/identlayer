/**
 * Who may decide for an organisation now: the one rule behind every place
 * that asks "who is the officer here" (officers pass, 11 December 2026).
 *
 * The app reads it to refuse a decision (requireNamedOfficer), to pick who
 * gets deadline reminders, who the system's report drafts are written as,
 * who a link holder's consent and the owner link records are read as, and
 * whether the organisation has an officer at all. Before this rule those
 * places each kept their own list, and the lists disagreed with the
 * decision gate: every desk officer named for a client counted whether or not
 * the client's accepted approval named them, and the client's own officers
 * kept counting after an accepted approval named the desk officer.
 *
 * Sources:
 *  - Brief section 5, "Decide on a party or deal": officer and deputy, yes;
 *    owner, agent and developer, no; "our managed officer", yes, "if named
 *    as the officer".
 *  - The sector pack's compliance officer rule: the supervisor approves the
 *    officer before the appointment (ER-087, ER-093, DG-083 in
 *    `ae.real_estate`). The platform reads that approval as the latest
 *    officer approval row, accepted by the platform's check
 *    (`officerApprovalState`, `officerMayDecide`).
 *  - Question 282: the desk officer decides once an accepted approval names
 *    them, and only while the desk still names them for the client.
 *  - Question 58: deputies are not separately approved, so a deputy's
 *    approval row is not read here.
 *  - Question 283: while a new upload waits for its check, nobody decides.
 *
 * The rule, stated in full:
 *  1. Only a brokerage has people who decide (brief 5: a developer does not
 *     decide; the desk and the platform decide for no one in their own name).
 *  2. Nobody decides unless the latest officer approval is accepted
 *     (`status` is `approved`). Before the first acceptance, and while a newer
 *     upload waits or was returned, the answer is nobody.
 *  3. The person that accepted approval names decides when they are an
 *     officer of the brokerage itself, or a desk officer (role `officer` at a
 *     managed service desk) whom the desk names as the client's officer.
 *     Any other officer of the brokerage, and any other desk officer, named
 *     on the desk or not, does not.
 *  4. Every deputy officer of the brokerage itself decides (brief 5,
 *     "Officer and deputy"), also when the approval names a desk officer.
 *     DG-085 (DNFBP Guidelines 7.1.1) has a deputy designated to cover the
 *     primary officer's absence; brief 5 lets the deputy decide without
 *     saying only in that absence, so a deputy decides beside whoever the
 *     approval names, never without an accepted approval. A desk
 *     deputy never decides for a client: the desk names only an officer
 *     (brief 5, "if named as the officer"; system-account.ts refuses naming a
 *     deputy).
 *
 * Pure: the caller reads the rows and passes them in.
 */
import type { OfficerApprovalState } from './account'
import { officerApprovalState, officerMayDecide } from './account'
import type { Caller, OrgType, Role } from './roles'
import type { Store } from './store'

export interface DeciderFacts {
  /** The organisation decisions are recorded for. */
  orgId: string
  orgType: OrgType
  /** Memberships of that organisation. Only `officer` and `deputy_officer` can count. */
  members: ReadonlyArray<{ userId: string; role: Role }>
  /** Desk assignments for this client at every managed service desk, with the person's role at their desk. */
  desk: ReadonlyArray<{ deskOrgId: string; userId: string; deskRole: Role; namedAsOfficer: boolean }>
  /** The organisation's officer approval as `officerApprovalState` reads it. */
  approval: Pick<OfficerApprovalState, 'status' | 'officerUserId'>
}

/** Why a person decides: the approval names them at the brokerage, they are its deputy, or the approval names them as the desk's officer. */
export type DeciderBasis = 'approved_officer' | 'deputy' | 'approved_desk_officer'

/** A person who may decide now, as the caller the store reads as: their own membership, at the brokerage or at the desk. */
export interface Decider extends Caller {
  basis: DeciderBasis
}

/**
 * Everyone who may decide for the organisation now. The person the approval
 * names comes first, then the deputies in membership order, so a reader that
 * takes one person reads as the approved officer when there is one.
 */
export function decidersOf(facts: DeciderFacts): Decider[] {
  if (facts.orgType !== 'brokerage') return []
  if (!officerMayDecide(facts.approval)) return []
  const named = facts.approval.officerUserId
  const out: Decider[] = []
  const seen = new Set<string>()
  const add = (decider: Decider) => {
    if (seen.has(decider.userId)) return
    seen.add(decider.userId)
    out.push(decider)
  }
  if (named !== null) {
    const own = facts.members.find((row) => row.userId === named && row.role === 'officer')
    if (own) add({ userId: named, orgId: facts.orgId, role: 'officer', orgType: 'brokerage', basis: 'approved_officer' })
    const desk = facts.desk.find((row) => row.userId === named && row.namedAsOfficer && row.deskRole === 'officer')
    if (own === undefined && desk) add({ userId: named, orgId: desk.deskOrgId, role: 'officer', orgType: 'managed_service', basis: 'approved_desk_officer' })
  }
  for (const row of facts.members) {
    if (row.role === 'deputy_officer') add({ userId: row.userId, orgId: facts.orgId, role: 'deputy_officer', orgType: 'brokerage', basis: 'deputy' })
  }
  return out
}

/** Whether one person, by their own membership (`orgId` is where they are a member), may decide for the organisation now. */
export function mayDecideFor(facts: DeciderFacts, person: Pick<Caller, 'userId' | 'orgId'>): boolean {
  return decidersOf(facts).some((decider) => decider.userId === person.userId && decider.orgId === person.orgId)
}

/**
 * The facts `decidersOf` reads, from a store (writes pass, 11 December 2026):
 * the organisation's type and members, every managed service desk's
 * assignments for it with the person's role at the desk, and its officer
 * approval rows read by `officerApprovalState`. The app's system paths
 * (apps/compliance/src/server/deciders.ts) and the caller-scoped store
 * (./scoped-store.ts) read it here. Null for an organisation not on record,
 * unless `typeIfUnknown` is given: the scoped and local stores count an
 * organisation not on record as its own member claims it to be.
 */
export async function readDeciderFacts(store: Store, orgId: string, typeIfUnknown?: OrgType): Promise<DeciderFacts | null> {
  const found = await store.organisations.get(orgId)
  if (found === null && typeIfUnknown === undefined) return null
  const org = { type: found?.type ?? (typeIfUnknown as OrgType) }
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

/**
 * Event kinds that record a decision: written only by someone who may decide
 * for the organisation now. Each is emitted by a use case behind
 * requireNamedOfficer (apps/compliance/src/server/usecases: recordDecision,
 * recordMatchDecision, markReportReady, markReportFiled, legalHolds,
 * verifySourceOfFunds, engagementReview, policies, businessRisk through
 * requireProgrammeSigner, and buyerFiles). The database holds the same list
 * (app.event_kind_decides, 20261211121500_every_decider_write.sql and
 * 20261211190000_remaining_decider_writes.sql), and
 * packages/db/src/deciders-parity.test.ts holds the two together.
 */
export const DECIDER_EVENT_KINDS: readonly string[] = [
  'match.decision_recorded',
  'report.marked_ready',
  'report.filed',
  'report_filing.recorded',
  'legal_hold.placed',
  'legal_hold.released',
  'source_of_funds.verified',
  'source_of_wealth.verified',
  'engagement.red_flag_recorded',
  'engagement.control_confirmed',
  'programme.policy.approved',
  'programme.risk_assessment.signed_off',
  /*
   * The buyer file (dbwrites pass, 11 December 2026): issuing one attests to
   * a developer outside the brokerage that the named officer's decision
   * cleared the buyer, sharing it discloses that record (brief 8: only with
   * the buyer's consent), and withdrawing a share undoes the disclosure, as
   * releasing a legal hold undoes a hold. CLAUDE.md rule 1: a named officer
   * decides. buyerFiles.ts emits each behind requireNamedOfficer. Whether a
   * share may be withdrawn while nobody decides is question 341.
   */
  'file.issued',
  'file.shared',
  'file.share_withdrawn',
]

/** The inspection pack's own events: the decider or the brokerage's owner (inspection.ts, requirePackOfficer; question 180). */
export const PACK_EXPORT_EVENT_KINDS: readonly string[] = ['inspection.exported', 'inspection.downloaded']

/** Whether an event of this kind records a decision: every `decision.*` kind and DECIDER_EVENT_KINDS. */
export function eventKindDecides(kind: string): boolean {
  return kind.startsWith('decision.') || DECIDER_EVENT_KINDS.includes(kind)
}

/** Whether an event of this kind is the inspection pack's export or download. */
export function eventKindExportsPack(kind: string): boolean {
  return PACK_EXPORT_EVENT_KINDS.includes(kind)
}
