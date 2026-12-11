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
import { officerMayDecide } from './account'
import type { Caller, OrgType, Role } from './roles'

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
