/**
 * Invitations to join an organisation (open question 54, answered in the
 * schema on 10 December 2026; seats, question 153).
 *
 * An owner or admin invites a person by email with a role. The invitation is
 * a record of its own: the organisation, a hash of the address (the address
 * itself is not kept), the role, a hash of a single-use token, who sent it,
 * when it ends, and its state. The token goes out in the email and nowhere
 * else. Accepting it, signed in or just signed up with the same address, adds
 * the membership of the inviting organisation with the invited role, and the
 * invitation is closed in the same write.
 *
 * States: `pending` until it is accepted, withdrawn by an owner or admin, or
 * its time runs out. A pending invitation holds a seat; the others do not.
 *
 * Seats: one more invitation is refused when the members plus the pending
 * invitations already fill the seat limit given with it. The check and the
 * insert are one step that nothing else can interleave with: in the local
 * store a synchronous check-and-push with no await between
 * (registerLocalInvitations), in the database a trigger that locks the
 * organisation's row first (`app.invitations_seat_lock`,
 * supabase/migrations/20261210260000_team_invitations_and_org_states.sql).
 *
 * Pure functions and the local registry. No network.
 */
import { sha256Hex } from './hash'
import type { Role } from './roles'
import type { Store } from './store'

/** How long an invitation can be accepted, and holds a seat. Our number, kept from question 153; no rule sets it. */
export const INVITATION_LIFETIME_DAYS = 14

export type InvitationStatus = 'pending' | 'accepted' | 'withdrawn' | 'expired'

export interface InvitationRow {
  id: string
  orgId: string
  /** SHA-256 of the address, trimmed and in lower case (invitationEmailHash). */
  emailHash: string
  role: Role
  /** SHA-256 of the token sent in the email (invitationTokenHash). The token itself is never stored. */
  tokenHash: string
  invitedBy: string
  /** The seat limit the invitation was checked against, or null when none was enforced. */
  seatLimit: number | null
  status: InvitationStatus
  /** ISO 8601 UTC. */
  createdAt: string
  /** ISO 8601 UTC. After it the invitation cannot be accepted and holds no seat. */
  expiresAt: string
  /** When it was accepted, withdrawn or marked expired, and by whom (a person's id, or `system:database`). */
  closedAt: string | null
  closedBy: string | null
}

export type NewInvitation = Pick<InvitationRow, 'orgId' | 'emailHash' | 'role' | 'tokenHash' | 'invitedBy' | 'seatLimit' | 'expiresAt'> & { id?: string }

export type InvitationCreateResult = { result: 'created'; invitation: InvitationRow } | { result: 'seats_full' } | { result: 'already_invited' } | { result: 'not_inviter' }

/**
 * Whether a person holding `senderRole` may send an invitation for `role`
 * (review of the team polish pass): the owner any invitable role, an admin
 * an agent or viewer only, as the memberships policies say only the owner
 * appoints admins (20261208100400_hardening.sql, section 3). Null for someone
 * who is not a member. Checked when the invitation is written, in the same
 * step, by the local store and by `app.invitations_sender_may_invite`
 * (20261210284000_team_polish_review.sql), so a sender demoted or removed at
 * the same moment leaves no waiting invitation behind.
 */
export function maySendInvitation(senderRole: Role | null, role: Role): boolean {
  if (senderRole === 'owner') return true
  return senderRole === 'admin' && (role === 'agent' || role === 'viewer')
}

/** Why an invitation cannot be accepted. Each is shown to the person in plain words; none says anything about the organisation's records. */
export type InvitationRefusal = 'wrong_email' | 'expired' | 'used' | 'withdrawn'

/** The address as it is compared: trimmed, lower case, hashed. */
export function invitationEmailHash(email: string): string {
  return sha256Hex(`invitation-email\n${email.trim().toLowerCase()}`)
}

/** The hash a token is stored and looked up by. */
export function invitationTokenHash(token: string): string {
  return sha256Hex(`invitation-token\n${token}`)
}

/** A token as it appears in an invitation's address: 43 base64url characters (32 random bytes). */
export const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

/** When an invitation sent at `at` ends. */
export function invitationExpiry(at: Date, days: number = INVITATION_LIFETIME_DAYS): string {
  return new Date(at.getTime() + days * 86_400_000).toISOString()
}

/** The state as of `now`: a pending invitation whose time has run out reads as expired, whatever is stored. */
export function invitationState(row: Pick<InvitationRow, 'status' | 'expiresAt'>, now: Date): InvitationStatus {
  if (row.status === 'pending' && Date.parse(row.expiresAt) <= now.getTime()) return 'expired'
  return row.status
}

/** Whether the invitation holds a seat at `now`: only while it can still be accepted. */
export function holdsSeat(row: Pick<InvitationRow, 'status' | 'expiresAt'>, now: Date): boolean {
  return invitationState(row, now) === 'pending'
}

/** Seats taken: every membership, and every invitation still holding a seat. */
export function seatsTaken(memberships: number, invitations: ReadonlyArray<Pick<InvitationRow, 'status' | 'expiresAt'>>, now: Date): number {
  return memberships + invitations.filter((row) => holdsSeat(row, now)).length
}

/**
 * Whether the person whose address hashes to `emailHash` may accept now.
 * Null when they may. The address is checked first only for a pending
 * invitation, so a used or withdrawn one says the same to anybody.
 */
export function acceptanceRefusal(row: Pick<InvitationRow, 'status' | 'expiresAt' | 'emailHash'>, input: { emailHash: string; now: Date }): InvitationRefusal | null {
  const state = invitationState(row, input.now)
  if (state === 'accepted') return 'used'
  if (state === 'withdrawn') return 'withdrawn'
  if (state === 'expired') return 'expired'
  return row.emailHash === input.emailHash ? null : 'wrong_email'
}

/** Roles that may send and withdraw invitations (requireInviter in the app). */
export const INVITER_ROLES: readonly Role[] = ['owner', 'admin']

export function mayInvite(role: Role): boolean {
  return INVITER_ROLES.includes(role)
}

/** Why an invitation was withdrawn without anyone pressing "Withdraw". */
export type SenderWithdrawalReason = 'sender_left' | 'sender_role_changed'

/**
 * When a membership changes or goes, whether its person's pending invitations
 * there are withdrawn, and why: they sent them as an owner or admin and have
 * left the organisation (`after` null) or no longer hold either role. Null
 * when nothing is withdrawn. The database's trigger
 * `app.memberships_withdraw_invitations` and the local store follow it.
 */
export function senderWithdrawal(before: { role: Role }, after: { role: Role } | null): SenderWithdrawalReason | null {
  if (!mayInvite(before.role)) return null
  if (after === null) return 'sender_left'
  return mayInvite(after.role) ? null : 'sender_role_changed'
}

/** The pending invitations `userId` sent in `orgId` that still hold a seat at `now`, the ones a sender withdrawal closes. */
export function invitationsSentBy<T extends Pick<InvitationRow, 'orgId' | 'invitedBy' | 'status' | 'expiresAt'>>(rows: readonly T[], orgId: string, userId: string, now: Date): T[] {
  return rows.filter((row) => row.orgId === orgId && row.invitedBy === userId && holdsSeat(row, now))
}

/* Storage ------------------------------------------------------------------ */

/**
 * Where invitations are kept. The local store (registerLocalInvitations) and
 * the database (createPostgresInvitations in packages/db) implement it, both
 * as the server: no signed-in person reads or writes an invitation directly.
 */
export interface InvitationsPort {
  /**
   * Records a pending invitation unless every seat is taken (members plus
   * pending invitations reach `seatLimit`) or the same address already has a
   * pending one in the organisation. Pending invitations whose time has run
   * out are marked expired first. `not_inviter` when `invitedBy` is a person
   * who may not send it now (maySendInvitation); a `system:` sender is the
   * server's own and is not checked.
   */
  create(input: NewInvitation, now: Date): Promise<InvitationCreateResult>
  list(orgId: string): Promise<InvitationRow[]>
  byTokenHash(tokenHash: string): Promise<InvitationRow | null>
  /**
   * Closes a pending invitation as accepted or withdrawn. `not_pending` when it
   * is not pending any more (or, for an acceptance, its time has run out).
   * Two closes at once: one is `closed`, the other `not_pending`.
   */
  close(orgId: string, id: string, change: { status: 'accepted' | 'withdrawn'; by: string; at: Date }): Promise<'closed' | 'not_pending'>
}

const INVITATIONS = new WeakMap<Store, InvitationsPort>()

/** The local store's invitations, or null for any other store (the database keeps its own, app.invitations). */
export function localInvitations(store: Store): InvitationsPort | null {
  return INVITATIONS.get(store) ?? null
}

/** Used by ./local-store.ts only. */
export function registerLocalInvitations(store: Store, port: InvitationsPort): void {
  INVITATIONS.set(store, port)
}
