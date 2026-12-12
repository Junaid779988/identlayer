/**
 * The system port's account operations: sign-up, the platform team's checks
 * and the emergency switch. Each needs more than the acting person's rights
 * (a new organisation has no members yet; a platform admin is not a member of
 * the organisations it checks), so each is narrow and returns names, states
 * and counts only. Nothing here reads a party, a decision, a report or an
 * officer-only event.
 *
 * Spread into createSystemPort (./system.ts).
 */
import {
  approvedRowId,
  EmergencyAccessHeldError,
  EmergencyAccessRefusedError,
  EMERGENCY_EVENT,
  emergencyStateFrom,
  hashCanonical,
  mayRequestReset,
  OfficerApprovalCheckedError,
  approvalReplacedByUpload,
  officerApprovalState,
  OFFICER_APPROVAL_EVENT,
  parseReturnEventKind,
  returnEventKind,
  SECOND_FACTOR_RESET_EVENT,
  SECOND_FACTOR_RESET_SUBJECT,
  secondFactorResets,
  sha256Hex,
  type Caller,
  type EmergencyAccessRow,
  type OfficerApprovalReturnReason,
  type OfficerApprovalState,
  type OrganisationEmergencyState,
  type OrganisationRow,
  type Store,
  localStoreAtomically,
  acceptanceRefusal,
  invitationExpiry,
  invitationState,
  localInvitations,
  mayInvite,
  maySendInvitation,
  type InvitationRefusal,
  type InvitationsPort,
  type InvitationStatus,
  type ManagedServicePlan,
} from '@identlayer/core'
import { READ_ONLY_REFUSAL } from './account-store'
import { roleRequiresMfa } from './access'
import { UseCaseError } from './usecases/_ctx'

export interface PlatformOrganisation {
  id: string
  name: string
  type: OrganisationRow['type']
  createdAt: string
  plan: string | null
  sectorPackIds: string[]
  members: number
  /** Members per role. Counts only, never names. */
  roles: Record<string, number>
  tradeLicenceNumber: string | null
  licensingAuthority: string | null
  jurisdictionKind: OrganisationRow['jurisdictionKind']
  approval: OfficerApprovalState
  /**
   * The officer approval the latest upload would replace, while that upload
   * waits for the platform's check or was returned; null otherwise (core
   * approvalReplacedByUpload, leftovers pass). A member id and a date only.
   */
  approvalReplaces: { officerUserId: string; approvedAt: string } | null
  emergency: OrganisationEmergencyState
  onboardingCompleted: boolean
}

/** One line of an organisation's platform history: what the platform team and sign-up did. Never party events. */
export interface PlatformEvent {
  id: string
  kind: string
  at: string
  actor: string
}

export interface OrganisationUsage {
  orgId: string
  name: string
  verifications: number
  screenings: number
}

export interface AccountSystemPort {
  /**
   * Create an organisation: a brokerage or developer for a new sign-up, or
   * any of brokerage, developer or managed service when the platform team
   * makes one (platformAdmin.ts, with `actor` the person). It has no members
   * until addFirstOwner.
   */
  createOrganisation(input: { name: string; at: Date; type?: 'brokerage' | 'developer' | 'managed_service'; actor?: string }): Promise<{ orgId: string }>
  /** Make the person who signed up (or was invited by the platform team) the owner. Refused once the organisation has any member. */
  addFirstOwner(input: { orgId: string; userId: string; at: Date }): Promise<'added' | 'refused'>
  /** Every organisation, with its officer approval and emergency state. */
  platformOrganisations(): Promise<PlatformOrganisation[]>
  platformOrganisation(orgId: string): Promise<{ organisation: PlatformOrganisation; history: PlatformEvent[] } | null>
  /** The approval state of one organisation, read the way the platform reads it. */
  officerApproval(orgId: string): Promise<OfficerApprovalState | null>
  /**
   * Every document path an officer approval row of the organisation names,
   * every row and kind (an upload, its acceptance, a desk officer's), for the
   * platform's list of stored documents no approval names (shares leftovers
   * pass, 11 December 2026; question 369). Paths only.
   */
  officerDocumentPaths(orgId: string): Promise<string[]>
  /**
   * Log a platform owner's or admin's opening of an unclaimed officer approval document in the
   * organisation's access log (leftovers pass, 11 December 2026; question 369). The row names the
   * stored path, as the document has no file row; the store and the database refuse any other
   * reader, path or folder (access_log_stored_path_alone, access_log_stored_path_guard). Returns
   * the row's id and the time the store gave it.
   */
  logUnclaimedDocumentRead(input: { orgId: string; path: string; viewerUserId: string; viewerOrgId: string; at: Date }): Promise<{ readId: string; at: string }>
  /** One such logged read, or null: what the platform's short link to it opens. */
  unclaimedDocumentRead(orgId: string, readId: string): Promise<{ path: string; viewerUserId: string; at: string } | null>
  /**
   * Record the platform's check of an uploaded approval. Only the latest
   * upload, and only while it waits, can be checked: anything else is a
   * conflict and nothing is written.
   */
  recordOfficerApprovalCheck(input: { orgId: string; submissionId: string; outcome: 'approved' | 'returned'; reason: OfficerApprovalReturnReason | null; actorUserId: string; at: Date }): Promise<'recorded' | 'conflict' | 'not_found'>
  usageByOrganisation(period: { from: string; to: string }): Promise<OrganisationUsage[]>
  emergencyState(orgId: string): Promise<OrganisationEmergencyState>
  setEmergencyState(input: { orgId: string; state: OrganisationEmergencyState; actorUserId: string; at: Date; reasonHash: string }): Promise<'recorded' | 'not_found' | 'unchanged'>
  /**
   * A signed-in person asks for their own lost second factor to be reset. The
   * caller passes the person from their own session, never from a form. Only
   * records the request; another owner approves it (approveSecondFactorReset).
   */
  requestSecondFactorReset(input: { orgId: string; userId: string; at: Date }): Promise<'recorded' | 'waiting' | 'not_member'>
  /**
   * Every organisation the person holds a membership in, of any kind
   * (brokerage, managed service, developer, platform). A second factor belongs
   * to the person's account, not to one organisation, so a reset approved in
   * one reaches every other (approveSecondFactorReset reads this).
   */
  organisationsOfPerson(userId: string): Promise<string[]>
  /**
   * Write an emergency access grant (brief, section 5) for a platform admin,
   * on the bare store, where the store (and in supabase mode the database)
   * checks who, the reason and the limit, stamps the start and writes the
   * officer-only `emergency_access.granted` event to the organisation's chain.
   * The use-case passes the person from their own session, never from a form.
   * `held` when the person already holds a live grant there: the store (in
   * supabase mode the exclusion constraint emergency_access_one_live_grant)
   * refuses the second, so two requests at the same moment give one grant.
   */
  grantEmergencyAccess(input: { orgId: string; platformUserId: string; reason: string; expiresAt: Date }): Promise<{ result: 'granted'; grant: EmergencyAccessRow } | { result: 'not_found' } | { result: 'refused' } | { result: 'held' }>
  /** Every grant, newest first, with the organisation's name. For the platform team's own list: who, where, why and until when. */
  emergencyGrants(): Promise<Array<EmergencyAccessRow & { orgName: string }>>
  /**
   * Record the plan an owner chose during onboarding (choosePlan, which has
   * checked the owner and the plan). Through the server, not the owner's own
   * store: the plan is what billing will charge for, so in supabase mode no
   * signed-in person holds a right to write it. Refused while the platform
   * team holds the organisation, as any write of a person is.
   */
  recordPlanChoice(input: { orgId: string; planId: string }): Promise<void>
  /**
   * Runs `fn` so that its writes commit together or not at all. In supabase
   * mode every statement any store makes during it joins one database
   * transaction (atomically in packages/db), the person's bound store and
   * the service role's alike. In local mode the local store's own
   * transaction (localStoreAtomically in packages/core): nothing reaches the
   * file until `fn` succeeds, and what `fn` wrote is taken back when it
   * throws. Never wraps a call to an outside service: an invitation or an
   * email cannot be rolled back, so the use-case's own undo steps take back
   * what such a call made (see ./usecases/_undo.ts).
   */
  atomically<T>(fn: () => Promise<T>): Promise<T>
  /**
   * Holds the organisation's row until the open `atomically` ends, so a
   * read-then-write of its settings or branding cannot lose a save made at
   * the same moment. Supabase mode: `select ... for update` in the one
   * database transaction (lockOrganisationRow in packages/db). Local mode:
   * nothing to do, the local store's transaction already makes writers wait.
   * Call it inside `atomically`, before the read (hardening, 10 December 2026).
   */
  lockOrganisation(orgId: string): Promise<void>
  /**
   * Holds the organisation's decider lock until the open `atomically` ends
   * (dbwrites pass, 11 December 2026): the lock every officer approval row
   * and every decider-checked write takes in the database
   * (app.lock_deciders), so a read of the approval state after it sees every
   * upload and acceptance committed before it, and none is committed between
   * the read and the write. Supabase mode: lockDeciders in packages/db.
   * Local mode: nothing to do, the local store's transaction already makes
   * writers wait. Call it inside `atomically`, before the read.
   */
  lockDeciders(orgId: string): Promise<void>
  /** Developer organisations that signed themselves up, waiting or confirmed, for /admin/developers. Names and counts only. */
  developersForConfirmation(): Promise<DeveloperForConfirmation[]>
  /**
   * The platform team confirms a developer that signed itself up, so
   * brokerages may share buyer files with it: `organisation.developer_confirmed`
   * on the developer's chain (actor: the platform person) and
   * `platform.developer_confirmed` on the platform's, in one transaction,
   * with a hash of the written reason. `conflict` when it is already
   * confirmed (also for two at the same moment: the database keeps one),
   * `not_found` for anything that is not a self-made developer.
   */
  confirmDeveloper(input: { orgId: string; staffUserId: string; reason: string; at: Date }): Promise<'confirmed' | 'conflict' | 'not_found'>
  /**
   * Managed service desks for the platform team (platformDesks.ts): each desk
   * with its officers (by id and role) and their assignments to client
   * brokerages, and the brokerages a desk could take on. Names and roles
   * only; nothing of a client's records.
   */
  managedDesks(): Promise<ManagedDeskOverview[]>
  /**
   * Add a person who already has an account to a desk as its officer or
   * deputy. The membership and its event are one write. `refused` unless the
   * organisation is a managed service and the person is not in it yet.
   */
  addDeskOfficer(input: { managedOrgId: string; userId: string; role: 'officer' | 'deputy_officer'; actor: string; at: Date }): Promise<'added' | 'refused' | 'not_found'>
  /**
   * Assign a desk officer to a client, as its named officer or to assist,
   * change how they are assigned, or end the assignment. The row change and
   * its events (on the client's chain and the desk's, both officer-only) are
   * one write. A client has one named desk officer at a time: naming a
   * second is a `conflict` until the first is changed or ended.
   */
  setManagedAssignment(input: { managedOrgId: string; clientOrgId: string; userId: string; assignment: 'named' | 'assisting' | 'none'; actor: string; reasonHash: string; at: Date; clientPlan: ManagedServicePlan }): Promise<'recorded' | 'unchanged' | 'not_found' | 'conflict' | 'refused'>
  /**
   * The desk officer named for a client brokerage, for the client's owner
   * (deskOfficerApproval.ts, desk pass): the person's id and the desk's
   * name, or null when no desk names an officer for it, or the one named is
   * no longer an officer at the desk. Reads only; nothing of a desk's other
   * clients. A client has one named desk officer at a time (setManagedAssignment).
   */
  namedDeskOfficer(clientOrgId: string): Promise<{ userId: string; managedOrgId: string; deskName: string } | null>
  /**
   * Record, for the platform team, a clean-up a use-case could not finish
   * after a failed step: an account to remove from the sign-in service, or a
   * membership to take out. Written to the platform organisation's own
   * chain (`operator.*`), naming the person by id only. With no platform
   * organisation it is logged on the server only, and `logged` is returned.
   */
  recordOperatorTask(input: { kind: OperatorTaskKind; orgId: string | null; userId: string; at: Date; tries: number }): Promise<'recorded' | 'logged'>
  /** The clean-ups recorded by recordOperatorTask, oldest first, each with whether an operator has recorded it as done. */
  operatorTasks(): Promise<OperatorTask[]>
  /**
   * For a membership task: the organisations where the person is officer with
   * no approval on record for them, the ones a failed officer naming leaves
   * (settleInvitedOfficer in ./usecases/_undo.ts). A task names the person
   * only (its summary may hold no identifier), so the organisation is read
   * from the record as it stands now. Null when it could not be read.
   */
  officerWithoutApproval(userId: string): Promise<string[] | null>
  /**
   * An operator records a task as done. Append-only: a new
   * `operator.task_done` event on the platform's chain naming the task, never
   * a change to the task's own event. `not_found` for a task that is not on
   * the chain, `conflict` for one already recorded as done.
   */
  recordOperatorTaskDone(input: { taskId: string; actorUserId: string; at: Date }): Promise<'recorded' | 'not_found' | 'conflict'>
  /**
   * Team invitations (open question 54). The use-case checks who may invite
   * and computes the seat limit; this writes the invitation and its
   * `member.invited` event as one write, unless every seat is taken or the
   * address already has a pending invitation here. Ids, roles and dates only:
   * the address is kept as a hash.
   */
  createInvitation(input: { orgId: string; emailHash: string; role: InvitableRole; tokenHash: string; invitedBy: string; seatLimit: number | null; at: Date }): Promise<
    { result: 'created'; invitationId: string; expiresAt: string } | { result: 'seats_full' | 'already_invited' | 'not_inviter' }
  >
  /** The organisation's invitations, newest first, each in its state as of `at`. */
  invitationsOf(orgId: string, at: Date): Promise<TeamInvitation[]>
  /** An owner or admin withdraws a pending invitation: it can no longer be accepted and holds no seat. One write with its event. */
  withdrawInvitation(input: { orgId: string; invitationId: string; actorUserId: string; at: Date }): Promise<'withdrawn' | 'not_found' | 'not_pending'>
  /**
   * "Resend": a new token for a pending invitation (team polish pass). The
   * old row is closed as withdrawn, so its link stops working, and a new
   * pending row with the same hashed address and role is written with a new
   * token hash and a fresh lifetime, each with its event, as one write. The
   * address is not stored (question 160), so the owner or admin types it
   * again: `wrong_email` when it does not hash to the invitation's address.
   * Of two resends at once, one is `resent` and the other `not_pending`.
   */
  resendInvitation(input: { orgId: string; invitationId: string; emailHash: string; tokenHash: string; actorUserId: string; seatLimit: number | null; at: Date }): Promise<
    { result: 'resent'; invitationId: string; role: InvitableRole; expiresAt: string } | { result: 'not_found' | 'not_pending' | 'wrong_email' | 'seats_full' | 'not_inviter' }
  >
  /** What the invitation page may show for a token: the organisation's name and kind, the role and the state. Null for a token that names none. */
  invitationForToken(tokenHash: string, at: Date): Promise<{ orgId: string; orgName: string; orgType: OrganisationRow['type']; role: InvitableRole; state: InvitationStatus; /** False while the platform holds the organisation (suspended or read only): nobody joins it then. */ available: boolean } | null>
  /**
   * The person whose address hashes to `emailHash` accepts: the invitation is
   * closed, the membership of the inviting organisation is added with the
   * invited role, and both events are written, as one write. Refused for the
   * wrong address and for an invitation used, withdrawn or run out, and
   * `unavailable` while the platform holds the organisation (suspended or
   * read only, question 59): nobody joins it then, and the invitation waits.
   */
  acceptInvitation(input: { tokenHash: string; userId: string; emailHash: string; at: Date }): Promise<
    { result: 'accepted'; orgId: string; role: InvitableRole; membershipId: string } | { result: InvitationRefusal | 'not_found' | 'already_member' | 'unavailable' }
  >
}

/** Roles an invitation may give: never an officer role, never owner. */
export type InvitableRole = 'admin' | 'agent' | 'viewer'

export interface TeamInvitation {
  id: string
  role: InvitableRole
  state: InvitationStatus
  sentAt: string
  expiresAt: string
  closedAt: string | null
}

export const INVITATION_EVENT = { sent: 'member.invited', resent: 'member.invitation_resent', withdrawn: 'member.invitation_withdrawn', accepted: 'member.invitation_accepted' } as const

export interface ManagedDeskOverview {
  orgId: string
  name: string
  officers: Array<{ userId: string; role: 'owner' | 'admin' | 'officer' | 'deputy_officer' | 'agent' | 'viewer' }>
  /** `clientPlan`: the client's plan recorded when the assignment was made, null for a row made before it was recorded (trusts leftovers pass). */
  assignments: Array<{ id: string; clientOrgId: string; clientName: string; userId: string; namedAsOfficer: boolean; since: string; clientPlan: ManagedServicePlan | null }>
}

/** The events of a desk assignment change, on the client's chain and on the desk's. Officer-only: an agent of the client is not told who staffs its compliance. */
export const DESK_ASSIGNMENT_EVENT = { made: 'desk.assignment_made', changed: 'desk.assignment_changed', ended: 'desk.assignment_ended', officerAdded: 'desk.officer_added' } as const

/** The actor of an organisation made by its own sign-up (createOrganisation's default). */
export const SIGN_UP_ACTOR = 'system:sign_up'

/** The event the platform team's confirmation of a self-made developer is written as, on the developer's chain (20261210254300_developer_confirmation.sql). */
export const DEVELOPER_CONFIRMED_EVENT = 'organisation.developer_confirmed'

/** A developer organisation the platform team may need to confirm (open question 144). */
export interface DeveloperForConfirmation {
  orgId: string
  name: string
  /** When it signed itself up. */
  signedUpAt: string
  members: number
  /** Null while it waits; then when and by whom (a platform person's id). */
  confirmed: { at: string; by: string } | null
}

/**
 * Whether a developer organisation may be offered a buyer file: one the
 * platform team made (`platform_made`), one that signed itself up and is not
 * yet confirmed (`awaiting`), or one the platform team confirmed. A
 * confirmation counts only when its actor is an owner or admin of a platform
 * organisation now, as the database checks (app.developer_confirmed).
 */
export async function developerStanding(store: Store, org: Pick<OrganisationRow, 'id' | 'type'>): Promise<{ state: 'platform_made' | 'awaiting' | 'confirmed' | 'unreadable'; signedUpAt: string | null; confirmed: { at: string; by: string } | null }> {
  const members = await store.memberships.list(org.id)
  const reader = members.find((row) => row.role === 'owner') ?? members[0]
  if (reader === undefined) return { state: 'unreadable', signedUpAt: null, confirmed: null }
  const caller: Caller = { userId: reader.userId, orgId: org.id, role: reader.role, orgType: org.type }
  const created = (await store.events.list(caller, org.id, { subjectType: 'organisation', kind: 'organisation.created' })).find((item) => item.actor === SIGN_UP_ACTOR)
  if (created === undefined) return { state: 'platform_made', signedUpAt: null, confirmed: null }
  const staff = new Set<string>()
  for (const platform of await store.organisations.list({ type: 'platform' })) {
    for (const row of await store.memberships.list(platform.id)) if (row.role === 'owner' || row.role === 'admin') staff.add(row.userId)
  }
  const confirmation = (await store.events.list(caller, org.id, { kind: DEVELOPER_CONFIRMED_EVENT })).find((item) => staff.has(item.actor))
  return {
    state: confirmation === undefined ? 'awaiting' : 'confirmed',
    signedUpAt: created.at,
    confirmed: confirmation === undefined ? null : { at: confirmation.at, by: confirmation.actor },
  }
}

/** What an operator has to do by hand after a failed step. */
export type OperatorTaskKind = 'remove_account' | 'remove_membership'

export interface OperatorTask {
  /** Stable for the task, from its kind, the person and the time it was recorded (operatorTaskId). */
  id: string
  kind: OperatorTaskKind
  /** The person, by id. Their organisations are found from their membership rows. */
  userId: string
  at: string
  /** How many times the app tried the removal before it recorded the task. Null for a task recorded before tries were kept. */
  tries: number | null
  /** When an operator recorded it as done, and who. Null while it waits. */
  done: { at: string; actor: string } | null
}

/** The event an operator's "done" is written as, on the platform's own chain. */
export const OPERATOR_TASK_DONE_EVENT = 'operator.task_done'
export const OPERATOR_TASK_SUBJECT = 'operator_task'

/**
 * The task's id, derived from what its event holds (kind, person, time), in
 * the form of a uuid: the "done" event names the task as its subject, and the
 * Postgres store keys subjects by uuid. The same task always has the same id.
 */
export function operatorTaskId(kind: OperatorTaskKind, userId: string, at: string): string {
  const hex = sha256Hex(`${kind}:${userId}:${at}`)
  const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/** The tries are kept in the task's summary, the one text an event holds besides its kind (the payload is stored as a hash). */
function operatorTaskSummary(kind: OperatorTaskKind, tries: number): string {
  const count = Math.max(0, Math.trunc(tries))
  return `${OPERATOR_TASK_SUMMARY[kind]}. ${count === 0 ? 'Not tried' : count === 1 ? 'Tried once' : `Tried ${count} times`}`
}

/** The refusal of a second "done" for one task (events_operator_task_done_once, 20261210190000_operator_queue_events.sql). */
function isSecondDone(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const { code, message } = error as { code?: unknown; message?: unknown }
  return code === '23505' && typeof message === 'string' && message.includes('events_operator_task_done_once')
}

/** The tries a task's summary names, or null for one written before tries were kept. */
export function triesFromSummary(summary: string): number | null {
  if (/\. Not tried$/.test(summary)) return 0
  if (/\. Tried once$/.test(summary)) return 1
  const match = /\. Tried (\d+) times$/.exec(summary)
  return match === null ? null : Number(match[1])
}

export const OPERATOR_TASK_EVENT: Record<OperatorTaskKind, string> = {
  remove_account: 'operator.remove_account',
  remove_membership: 'operator.remove_membership',
}
const OPERATOR_TASK_SUMMARY: Record<OperatorTaskKind, string> = {
  remove_account: 'An account left without an organisation after a failed step, to remove by hand',
  remove_membership: 'A membership left without its approval after a failed step, to remove by hand',
}

/**
 * The refusal a person's own store gives while the platform team holds the
 * organisation (guardAccountRecords in ./account-store.ts), for the few
 * writes a use-case makes through the server on a person's behalf.
 */
export async function refuseUnlessActive(state: OrganisationEmergencyState): Promise<void> {
  if (state === 'active') return
  if (state === 'read_only') throw new UseCaseError('blocked', 'Read only', [READ_ONLY_REFUSAL])
  throw new UseCaseError('not_permitted', 'Not permitted')
}

const PLATFORM_KINDS = /^(organisation\.|officer_approval\.|membership\.added|onboarding\.|plan\.)/

/**
 * The id of a new organisation: a random uuid, never derived from the name.
 * A plain uuid because the Postgres store keys organisations by uuid; the
 * demo organisations' readable ids (org-demo-...) exist only in local mode.
 */
function newOrgId(): string {
  return crypto.randomUUID()
}

function slugFor(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'organisation'
}

export function createAccountSystem(
  store: Store,
  options: {
    organisationsOfPerson?: (userId: string) => Promise<string[]>
    atomically?: <T>(fn: () => Promise<T>) => Promise<T>
    lockOrganisation?: (orgId: string) => Promise<void>
    lockDeciders?: (orgId: string) => Promise<void>
    invitations?: InvitationsPort
  } = {},
): AccountSystemPort {
  /* Supabase mode: app.invitations (createPostgresInvitations). Local mode: the local store's own. */
  function invitations(): InvitationsPort {
    const port = options.invitations ?? localInvitations(store)
    if (port === null) throw new Error('Invitations are not available on this store')
    return port
  }
  async function platformOrgs() {
    return store.organisations.list({ type: 'platform' })
  }
  /** Any confirmed member, to read the events every member may see. Platform events are never officer-only. */
  async function memberCaller(orgId: string): Promise<Caller | null> {
    const org = await store.organisations.get(orgId)
    if (org === null) return null
    const [member] = await store.memberships.list(orgId)
    if (member === undefined) return null
    return { userId: member.userId, orgId, role: member.role, orgType: org.type }
  }

  async function organisationsOfPerson(userId: string): Promise<string[]> {
    if (options.organisationsOfPerson !== undefined) return options.organisationsOfPerson(userId)
    const found: string[] = []
    for (const org of await store.organisations.list()) {
      if ((await store.memberships.list(org.id, { userId })).length > 0) found.push(org.id)
    }
    return found
  }

  /** Every operator task on the platform chains, oldest first, with the first "done" recorded for it. One entry per task id. */
  async function operatorQueue(): Promise<Array<{ task: OperatorTask; platformId: string }>> {
    const found = new Map<string, { task: OperatorTask; platformId: string }>()
    for (const platform of await platformOrgs()) {
      const caller = await memberCaller(platform.id)
      if (caller === null) continue
      const events = await store.events.list(caller, platform.id)
      const done = new Map<string, { at: string; actor: string }>()
      for (const item of events) {
        if (item.kind !== OPERATOR_TASK_DONE_EVENT || item.subjectType !== OPERATOR_TASK_SUBJECT) continue
        const earlier = done.get(item.subjectId)
        if (earlier === undefined || item.at < earlier.at) done.set(item.subjectId, { at: item.at, actor: item.actor })
      }
      for (const item of events) {
        const kind = (Object.keys(OPERATOR_TASK_EVENT) as OperatorTaskKind[]).find((key) => OPERATOR_TASK_EVENT[key] === item.kind)
        if (kind === undefined) continue
        const id = operatorTaskId(kind, item.subjectId, item.at)
        if (found.has(id)) continue
        found.set(id, { platformId: platform.id, task: { id, kind, userId: item.subjectId, at: item.at, tries: triesFromSummary(item.summary), done: done.get(id) ?? null } })
      }
    }
    return [...found.values()].sort((a, b) => (a.task.at < b.task.at ? -1 : a.task.at > b.task.at ? 1 : 0))
  }

  async function platformEvents(orgId: string) {
    const caller = await memberCaller(orgId)
    if (caller === null) return []
    return (await store.events.list(caller, orgId)).filter((event) => PLATFORM_KINDS.test(event.kind) && !event.officerOnly)
  }

  async function approvalOf(orgId: string, events?: Awaited<ReturnType<typeof platformEvents>>): Promise<OfficerApprovalState> {
    const rows = await store.officerApprovals.list(orgId)
    const list = events ?? (await platformEvents(orgId))
    const returns = list.flatMap((event) => {
      const reason = parseReturnEventKind(event.kind)
      return reason === null ? [] : [{ submissionId: event.subjectId, reason, at: event.at }]
    })
    return officerApprovalState(rows, returns)
  }

  async function describe(org: OrganisationRow): Promise<{ organisation: PlatformOrganisation; events: Awaited<ReturnType<typeof platformEvents>> }> {
    const members = await store.memberships.list(org.id)
    const roles: Record<string, number> = {}
    for (const member of members) roles[member.role] = (roles[member.role] ?? 0) + 1
    const events = await platformEvents(org.id)
    return {
      events,
      organisation: {
        id: org.id,
        name: org.name,
        type: org.type,
        createdAt: org.createdAt,
        plan: org.plan,
        sectorPackIds: [...org.sectorPackIds],
        members: members.length,
        roles,
        tradeLicenceNumber: org.tradeLicenceNumber,
        licensingAuthority: org.licensingAuthority,
        jurisdictionKind: org.jurisdictionKind,
        approval: await approvalOf(org.id, events),
        approvalReplaces: approvalReplacedByUpload(await store.officerApprovals.list(org.id)),
        emergency: emergencyStateFrom(events.map((event) => event.kind)),
        onboardingCompleted: events.some((event) => event.kind === 'onboarding.completed'),
      },
    }
  }

  const event = (orgId: string, input: { subjectType: string; subjectId: string; kind: string; actor: string; summary: string; payload: unknown; at: Date }) =>
    store.events.append(orgId, {
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      kind: input.kind,
      actor: input.actor,
      summary: input.summary,
      payloadHash: hashCanonical(input.payload),
      at: input.at.toISOString(),
      officerOnly: false,
    })

  /* Supabase mode: one database transaction (getSupabaseSystemOptions). Local mode: the local store's own (localStoreAtomically). */
  const transaction = options.atomically ?? localStoreAtomically(store) ?? (<T>(fn: () => Promise<T>) => fn())

  const officerEvent = (orgId: string, input: { subjectType: string; subjectId: string; kind: string; actor: string; summary: string; payload: unknown; at: Date }) =>
    store.events.append(orgId, {
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      kind: input.kind,
      actor: input.actor,
      summary: input.summary,
      payloadHash: hashCanonical(input.payload),
      at: input.at.toISOString(),
      officerOnly: true,
    })

  return {
    async atomically(fn) {
      return transaction(fn)
    },

    async lockOrganisation(orgId) {
      if (options.lockOrganisation !== undefined) await options.lockOrganisation(orgId)
    },

    async lockDeciders(orgId) {
      if (options.lockDeciders !== undefined) await options.lockDeciders(orgId)
    },

    async developersForConfirmation() {
      const found: DeveloperForConfirmation[] = []
      for (const org of await store.organisations.list({ type: 'developer' })) {
        const standing = await developerStanding(store, org)
        if (standing.state !== 'awaiting' && standing.state !== 'confirmed') continue
        found.push({ orgId: org.id, name: org.name, signedUpAt: standing.signedUpAt ?? org.createdAt, members: (await store.memberships.list(org.id)).length, confirmed: standing.confirmed })
      }
      /* Waiting first, oldest first; then confirmed, newest first. */
      return found.sort((a, b) =>
        (a.confirmed === null) !== (b.confirmed === null) ? (a.confirmed === null ? -1 : 1) : a.confirmed === null ? a.signedUpAt.localeCompare(b.signedUpAt) : (b.confirmed?.at ?? '').localeCompare(a.confirmed?.at ?? ''),
      )
    },

    async confirmDeveloper({ orgId, staffUserId, reason, at }) {
      const [platform] = await platformOrgs()
      if (platform === undefined) return 'not_found'
      try {
        return await transaction(async () => {
          const org = await store.organisations.get(orgId)
          if (org === null || org.type !== 'developer') return 'not_found' as const
          const standing = await developerStanding(store, org)
          if (standing.state === 'confirmed') return 'conflict' as const
          if (standing.state !== 'awaiting') return 'not_found' as const
          const payload = { orgId, reasonHash: hashCanonical(reason) }
          await event(orgId, { subjectType: 'organisation', subjectId: orgId, kind: DEVELOPER_CONFIRMED_EVENT, actor: staffUserId, summary: 'Developer confirmed by the platform team', payload, at })
          await event(platform.id, { subjectType: 'organisation', subjectId: orgId, kind: 'platform.developer_confirmed', actor: staffUserId, summary: 'Developer confirmed', payload, at })
          return 'confirmed' as const
        })
      } catch (error) {
        /* The second of two at the same moment: the database keeps one (events_developer_confirmed_once). */
        if ((error as { code?: string } | null)?.code === '23505' || /events_developer_confirmed_once/.test(error instanceof Error ? error.message : '')) return 'conflict'
        throw error
      }
    },

    async managedDesks() {
      const desks: ManagedDeskOverview[] = []
      const names = new Map((await store.organisations.list()).map((org) => [org.id, org.name]))
      for (const desk of await store.organisations.list({ type: 'managed_service' })) {
        const members = await store.memberships.list(desk.id)
        const rows = await store.managedAssignments.list(desk.id)
        desks.push({
          orgId: desk.id,
          name: desk.name,
          officers: members.map((row) => ({ userId: row.userId, role: row.role })),
          assignments: rows
            .map((row) => ({ id: row.id, clientOrgId: row.clientOrgId, clientName: names.get(row.clientOrgId) ?? '', userId: row.userId, namedAsOfficer: row.namedAsOfficer, since: row.createdAt, clientPlan: row.clientPlan ?? null }))
            .sort((a, b) => a.clientName.localeCompare(b.clientName) || (a.since < b.since ? -1 : 1)),
        })
      }
      return desks.sort((a, b) => a.name.localeCompare(b.name))
    },

    async addDeskOfficer({ managedOrgId, userId, role, actor, at }) {
      const desk = await store.organisations.get(managedOrgId)
      if (desk === null) return 'not_found'
      if (desk.type !== 'managed_service') return 'refused'
      if ((await store.memberships.list(managedOrgId, { userId })).length > 0) return 'refused'
      /* The membership and its event are one write. */
      await transaction(async () => {
        const membership = await store.memberships.insert(managedOrgId, { userId, role, mfaRequired: true })
        await event(managedOrgId, { subjectType: 'membership', subjectId: membership.id, kind: 'membership.added', actor, summary: 'Member added', payload: { role }, at })
      })
      return 'added'
    },

    async setManagedAssignment({ managedOrgId, clientOrgId, userId, assignment, actor, reasonHash, at, clientPlan }) {
      const desk = await store.organisations.get(managedOrgId)
      const client = await store.organisations.get(clientOrgId)
      if (desk === null || client === null) return 'not_found'
      if (desk.type !== 'managed_service' || client.type !== 'brokerage') return 'refused'
      const member = (await store.memberships.list(managedOrgId, { userId })).find((row) => row.role === 'officer' || row.role === 'deputy_officer')
      if (member === undefined) return 'refused'
      /* A deputy assists; only an officer is named for a client (the officer approval names one officer: requireNamedOfficer, open question 58). */
      if (assignment === 'named' && member.role !== 'officer') return 'refused'
      return transaction(async () => {
        /* Read inside the write, so two changes at the same moment cannot both name an officer. */
        const [current] = await store.managedAssignments.list(managedOrgId, { clientOrgId, userId })
        const wantNamed = assignment === 'named'
        if (assignment !== 'none' && current !== undefined && current.namedAsOfficer === wantNamed) return 'unchanged' as const
        if (assignment === 'none' && current === undefined) return 'unchanged' as const
        if (wantNamed) {
          for (const other of await store.organisations.list({ type: 'managed_service' })) {
            const named = (await store.managedAssignments.list(other.id, { clientOrgId })).find((row) => row.namedAsOfficer && !(other.id === managedOrgId && row.userId === userId))
            if (named !== undefined) return 'conflict' as const
          }
        }
        let rowId: string
        let kind: string
        let summary: string
        if (assignment === 'none') {
          rowId = (current as { id: string }).id
          await store.managedAssignments.remove(managedOrgId, rowId)
          kind = DESK_ASSIGNMENT_EVENT.ended
          summary = 'Desk officer assignment ended'
        } else if (current === undefined) {
          /* The client's plan as it stood when the assignment was made, written once with the row (trusts leftovers pass). */
          rowId = (await store.managedAssignments.insert(managedOrgId, { clientOrgId, userId, namedAsOfficer: wantNamed, clientPlan })).id
          kind = DESK_ASSIGNMENT_EVENT.made
          summary = wantNamed ? 'Desk officer assigned as the named officer' : 'Desk officer assigned to assist'
        } else {
          rowId = current.id
          await store.managedAssignments.update(managedOrgId, rowId, { namedAsOfficer: wantNamed })
          kind = DESK_ASSIGNMENT_EVENT.changed
          summary = wantNamed ? 'Desk officer is now the named officer' : 'Desk officer now assists'
        }
        const payload = { managedOrgId, clientOrgId, userId, assignment, reasonHash, clientPlan }
        await officerEvent(clientOrgId, { subjectType: 'managed_assignment', subjectId: rowId, kind, actor, summary, payload, at })
        await officerEvent(managedOrgId, { subjectType: 'managed_assignment', subjectId: rowId, kind, actor, summary, payload, at })
        return 'recorded' as const
      })
    },

    async namedDeskOfficer(clientOrgId) {
      for (const desk of await store.organisations.list({ type: 'managed_service' })) {
        for (const row of (await store.managedAssignments.list(desk.id, { clientOrgId })).filter((item) => item.namedAsOfficer)) {
          /* Only an officer is named (setManagedAssignment); one who has since left the desk or become a deputy names nobody. */
          if ((await store.memberships.list(desk.id, { userId: row.userId })).some((member) => member.role === 'officer')) return { userId: row.userId, managedOrgId: desk.id, deskName: desk.name }
        }
      }
      return null
    },

    async recordOperatorTask({ kind, orgId, userId, at, tries }) {
      const [platform] = await platformOrgs()
      if (platform === undefined) {
        console.error(`[operator task] ${kind}: no platform organisation to record it in`, { orgId, userId })
        return 'logged'
      }
      console.error(`[operator task] ${kind}`, { orgId, userId, tries })
      await event(platform.id, { subjectType: 'account', subjectId: userId, kind: OPERATOR_TASK_EVENT[kind], actor: 'system:integrity', summary: operatorTaskSummary(kind, tries), payload: { kind, orgId, userId, tries }, at })
      return 'recorded'
    },

    async operatorTasks() {
      return (await operatorQueue()).map(({ task }) => task)
    },

    async officerWithoutApproval(userId) {
      try {
        const found: string[] = []
        for (const orgId of await organisationsOfPerson(userId)) {
          const officer = (await store.memberships.list(orgId, { userId })).some((row) => row.role === 'officer')
          if (officer && (await store.officerApprovals.list(orgId, { userId })).length === 0) found.push(orgId)
        }
        return found
      } catch {
        return null
      }
    },

    async recordOperatorTaskDone({ taskId, actorUserId, at }) {
      /*
       * Read and write in one transaction: in local mode that holds every
       * other write until it ends; in supabase mode the database keeps one
       * "done" per task (events_operator_task_done_once), so the second of
       * two at the same moment is refused and answered as a conflict.
       */
      try {
        return await transaction(async () => {
          const found = (await operatorQueue()).find(({ task }) => task.id === taskId)
          if (found === undefined) return 'not_found' as const
          if (found.task.done !== null) return 'conflict' as const
          await event(found.platformId, { subjectType: OPERATOR_TASK_SUBJECT, subjectId: taskId, kind: OPERATOR_TASK_DONE_EVENT, actor: actorUserId, summary: 'Operator task recorded as done', payload: { taskId }, at })
          return 'recorded' as const
        })
      } catch (error) {
        if (isSecondDone(error)) return 'conflict'
        throw error
      }
    },

    async requestSecondFactorReset({ orgId, userId, at }) {
      const members = await store.memberships.list(orgId)
      const own = members.find((member) => member.userId === userId)
      if (own === undefined) return 'not_member'
      /* Read the chain as an owner of the organisation, who sees every event of it. */
      const org = await store.organisations.get(orgId)
      const reader = members.find((member) => member.role === 'owner') ?? own
      if (org === null) return 'not_member'
      const events = await store.events.list({ userId: reader.userId, orgId, role: reader.role, orgType: org.type }, orgId, { subjectType: SECOND_FACTOR_RESET_SUBJECT })
      const existing = secondFactorResets(events, at).find((request) => request.membershipId === own.id)
      if (!mayRequestReset(existing)) return 'waiting'
      await event(orgId, { subjectType: SECOND_FACTOR_RESET_SUBJECT, subjectId: own.id, kind: SECOND_FACTOR_RESET_EVENT.requested, actor: userId, summary: 'Second factor reset requested', payload: { membershipId: own.id }, at })
      return 'recorded'
    },

    async recordPlanChoice({ orgId, planId }) {
      await refuseUnlessActive(emergencyStateFrom((await platformEvents(orgId)).map((item) => item.kind)))
      await store.organisations.update(orgId, { plan: planId })
    },

    organisationsOfPerson,

    async createOrganisation({ name, at, type = 'brokerage', actor = SIGN_UP_ACTOR }) {
      const id = newOrgId()
      /* The organisation and its event are one write. */
      await transaction(async () => {
        await store.organisations.insert({
          id,
          type,
          name: name.trim(),
          slug: slugFor(name),
          tradeLicenceNumber: null,
          licensingAuthority: null,
          jurisdictionKind: null,
          goamlOrgReference: null,
          branding: { logoPath: null, accentColour: null },
          sectorPackIds: [],
          plan: null,
        })
        await event(id, { subjectType: 'organisation', subjectId: id, kind: 'organisation.created', actor, summary: 'Organisation created', payload: { type }, at })
      })
      return { orgId: id }
    },

    async addFirstOwner({ orgId, userId, at }) {
      const org = await store.organisations.get(orgId)
      if (org === null || org.type === 'platform' || (await store.memberships.list(orgId)).length > 0) return 'refused'
      /* The membership and its event are one write. */
      await transaction(async () => {
        const membership = await store.memberships.insert(orgId, { userId, role: 'owner', mfaRequired: true })
        await event(orgId, { subjectType: 'membership', subjectId: membership.id, kind: 'membership.added', actor: 'system:sign_up', summary: 'Member added', payload: { role: 'owner' }, at })
      })
      return 'added'
    },

    async platformOrganisations() {
      const found: PlatformOrganisation[] = []
      for (const org of await store.organisations.list()) found.push((await describe(org)).organisation)
      return found.sort((a, b) => a.name.localeCompare(b.name))
    },

    async platformOrganisation(orgId) {
      const org = await store.organisations.get(orgId)
      if (org === null) return null
      const { organisation, events } = await describe(org)
      const history = events.map((item) => ({ id: `${item.subjectId}:${item.at}:${item.kind}`, kind: item.kind, at: item.at, actor: item.actor })).sort((a, b) => (a.at < b.at ? 1 : -1))
      return { organisation, history }
    },

    async officerApproval(orgId) {
      if ((await store.organisations.get(orgId)) === null) return null
      return approvalOf(orgId)
    },

    async officerDocumentPaths(orgId) {
      const rows = await store.officerApprovals.list(orgId)
      return [...new Set(rows.flatMap((row) => (typeof row.documentPath === 'string' && row.documentPath.length > 0 ? [row.documentPath] : [])))]
    },

    async logUnclaimedDocumentRead({ orgId, path, viewerUserId, viewerOrgId, at }) {
      const row = await store.accessLog.append(orgId, { fileId: null, storedPath: path, viewerUserId, viewerOrgId, at: at.toISOString() })
      return { readId: row.id, at: row.at }
    },

    async unclaimedDocumentRead(orgId, readId) {
      const row = await store.accessLog.get(orgId, readId)
      if (row === null || typeof row.storedPath !== 'string' || row.storedPath.length === 0) return null
      return { path: row.storedPath, viewerUserId: row.viewerUserId, at: row.at }
    },

    async recordOfficerApprovalCheck({ orgId, submissionId, outcome, reason, actorUserId, at }) {
      const org = await store.organisations.get(orgId)
      if (org === null) return 'not_found'
      const state = await approvalOf(orgId)
      if (state.submissionId !== submissionId) return state.submissionId === null ? 'not_found' : 'conflict'
      if (state.status !== 'submitted') return 'conflict'
      const submission = await store.officerApprovals.get(orgId, submissionId)
      if (submission === null) return 'not_found'
      /* Another check of the same upload at the same moment closed it first: the store refuses this one (IL006 in the database). */
      const checkedFirst = (error: unknown): 'conflict' => {
        if (error instanceof OfficerApprovalCheckedError) return 'conflict'
        throw error
      }
      if (outcome === 'approved') {
        /* The acceptance and its event are one write. */
        const accepted = await transaction(async () => {
          const row = await store.officerApprovals.append(orgId, {
            id: approvedRowId(submissionId),
            userId: submission.userId,
            kind: submission.kind,
            outsourced: submission.outsourced,
            moetApprovalReference: submission.moetApprovalReference,
            documentPath: submission.documentPath,
            approvedAt: at.toISOString(),
          })
          await event(orgId, { subjectType: 'officer_approval', subjectId: submissionId, kind: OFFICER_APPROVAL_EVENT.approved, actor: actorUserId, summary: 'Officer approval document checked and accepted', payload: { rowId: row.id }, at })
          return 'recorded' as const
        }).catch(checkedFirst)
        return accepted
      }
      if (reason === null) return 'conflict'
      return event(orgId, { subjectType: 'officer_approval', subjectId: submissionId, kind: returnEventKind(reason), actor: actorUserId, summary: 'Officer approval document returned', payload: { reason }, at }).then(() => 'recorded' as const, checkedFirst)
    },

    async usageByOrganisation({ from, to }) {
      const usage: OrganisationUsage[] = []
      const inPeriod = (row: { createdAt: string }) => row.createdAt >= from && row.createdAt < to
      for (const org of await store.organisations.list()) {
        if (org.type !== 'brokerage') continue
        usage.push({
          orgId: org.id,
          name: org.name,
          verifications: (await store.verifications.list(org.id)).filter(inPeriod).length,
          screenings: (await store.screenings.list(org.id)).filter(inPeriod).length,
        })
      }
      return usage.sort((a, b) => a.name.localeCompare(b.name))
    },

    async emergencyState(orgId) {
      return emergencyStateFrom((await platformEvents(orgId)).map((item) => item.kind))
    },

    async grantEmergencyAccess({ orgId, platformUserId, reason, expiresAt }) {
      const org = await store.organisations.get(orgId)
      if (org === null || org.type === 'platform') return { result: 'not_found' as const }
      try {
        const grant = await store.emergencyAccess.append(orgId, { platformUserId, reason, grantedAt: '', expiresAt: expiresAt.toISOString() })
        return { result: 'granted' as const, grant }
      } catch (error) {
        if (error instanceof EmergencyAccessHeldError) return { result: 'held' as const }
        if (error instanceof EmergencyAccessRefusedError) return { result: 'refused' as const }
        throw error
      }
    },
    async emergencyGrants() {
      const grants: Array<EmergencyAccessRow & { orgName: string }> = []
      for (const org of await store.organisations.list()) {
        if (org.type === 'platform') continue
        for (const grant of await store.emergencyAccess.list(org.id)) grants.push({ ...grant, orgName: org.name })
      }
      return grants.sort((a, b) => (a.grantedAt < b.grantedAt ? 1 : a.grantedAt > b.grantedAt ? -1 : 0))
    },
    async setEmergencyState({ orgId, state, actorUserId, at, reasonHash }) {
      const org = await store.organisations.get(orgId)
      if (org === null || org.type === 'platform') return 'not_found'
      const current = emergencyStateFrom((await platformEvents(orgId)).map((item) => item.kind))
      if (current === state) return 'unchanged'
      const summary = state === 'suspended' ? 'Organisation suspended by the platform team' : state === 'read_only' ? 'Organisation set to read only by the platform team' : 'Organisation reinstated by the platform team'
      await event(orgId, { subjectType: 'organisation', subjectId: orgId, kind: EMERGENCY_EVENT[state], actor: actorUserId, summary, payload: { state, reasonHash }, at })
      return 'recorded'
    },

    async createInvitation({ orgId, emailHash, role, tokenHash, invitedBy, seatLimit, at }) {
      const expiresAt = invitationExpiry(at)
      return transaction(async () => {
        const made = await invitations().create({ orgId, emailHash, role, tokenHash, invitedBy, seatLimit, expiresAt }, at)
        if (made.result !== 'created') return { result: made.result }
        await event(orgId, { subjectType: 'invitation', subjectId: made.invitation.id, kind: INVITATION_EVENT.sent, actor: invitedBy, summary: `Invitation sent: ${role}`, payload: { role, expiresAt: made.invitation.expiresAt }, at })
        return { result: 'created' as const, invitationId: made.invitation.id, expiresAt: made.invitation.expiresAt }
      })
    },

    async invitationsOf(orgId, at) {
      return (await invitations().list(orgId))
        .map((row) => ({ id: row.id, role: row.role as InvitableRole, state: invitationState(row, at), sentAt: row.createdAt, expiresAt: row.expiresAt, closedAt: row.closedAt }))
        .sort((a, b) => (a.sentAt < b.sentAt ? 1 : a.sentAt > b.sentAt ? -1 : 0))
    },

    async withdrawInvitation({ orgId, invitationId, actorUserId, at }) {
      const found = (await invitations().list(orgId)).find((row) => row.id === invitationId)
      if (found === undefined) return 'not_found'
      return transaction(async () => {
        if ((await invitations().close(orgId, invitationId, { status: 'withdrawn', by: actorUserId, at })) !== 'closed') return 'not_pending' as const
        await event(orgId, { subjectType: 'invitation', subjectId: invitationId, kind: INVITATION_EVENT.withdrawn, actor: actorUserId, summary: `Invitation withdrawn: ${found.role}`, payload: { role: found.role }, at })
        return 'withdrawn' as const
      })
    },

    async resendInvitation({ orgId, invitationId, emailHash, tokenHash, actorUserId, seatLimit, at }) {
      const found = (await invitations().list(orgId)).find((row) => row.id === invitationId)
      if (found === undefined) return { result: 'not_found' as const }
      if (invitationState(found, at) !== 'pending') return { result: 'not_pending' as const }
      /* Before the address is compared, so an admin learns nothing about an admin's invitation (only the owner appoints admins). */
      const sender = (await store.memberships.list(orgId, { userId: actorUserId })).find((row) => mayInvite(row.role))
      if (!maySendInvitation(sender?.role ?? null, found.role)) return { result: 'not_inviter' as const }
      if (found.emailHash !== emailHash) return { result: 'wrong_email' as const }
      const role = found.role as InvitableRole
      return transaction(async () => {
        /* Closed first, so the new row takes the old one's seat and its one pending place for the address. */
        if ((await invitations().close(orgId, invitationId, { status: 'withdrawn', by: actorUserId, at })) !== 'closed') return { result: 'not_pending' as const }
        const made = await invitations().create({ orgId, emailHash, role, tokenHash, invitedBy: actorUserId, seatLimit, expiresAt: invitationExpiry(at) }, at)
        /* The resender may not send this one now (an admin for an admin, or demoted at this moment): nothing is kept. */
        if (made.result === 'not_inviter') throw new InvitationSenderError()
        /* Seats cut since it was sent: nothing is kept, the old invitation still waits. */
        if (made.result !== 'created') throw new InvitationSeatsError()
        await event(orgId, { subjectType: 'invitation', subjectId: invitationId, kind: INVITATION_EVENT.withdrawn, actor: actorUserId, summary: `Invitation withdrawn: ${role}`, payload: { role, reason: 'resent', replacedBy: made.invitation.id }, at })
        await event(orgId, { subjectType: 'invitation', subjectId: made.invitation.id, kind: INVITATION_EVENT.resent, actor: actorUserId, summary: `Invitation sent again: ${role}`, payload: { role, replaces: invitationId, expiresAt: made.invitation.expiresAt }, at })
        return { result: 'resent' as const, invitationId: made.invitation.id, role, expiresAt: made.invitation.expiresAt }
      }).catch((error: unknown) => {
        if (error instanceof InvitationSeatsError) return { result: 'seats_full' as const }
        if (error instanceof InvitationSenderError) return { result: 'not_inviter' as const }
        throw error
      })
    },

    async invitationForToken(tokenHash, at) {
      const row = await invitations().byTokenHash(tokenHash)
      if (row === null) return null
      const org = await store.organisations.get(row.orgId)
      if (org === null) return null
      const available = emergencyStateFrom((await platformEvents(org.id)).map((item) => item.kind)) === 'active'
      return { orgId: org.id, orgName: org.name, orgType: org.type, role: row.role as InvitableRole, state: invitationState(row, at), available }
    },

    async acceptInvitation({ tokenHash, userId, emailHash, at }) {
      const row = await invitations().byTokenHash(tokenHash)
      if (row === null) return { result: 'not_found' }
      const refusal = acceptanceRefusal(row, { emailHash, now: at })
      if (refusal !== null) return { result: refusal }
      const role = row.role as InvitableRole
      /* A held organisation (suspended or read only, question 59) takes no new member: the invitation waits. */
      const held = async () => emergencyStateFrom((await platformEvents(row.orgId)).map((item) => item.kind)) !== 'active'
      if (await held()) return { result: 'unavailable' }
      return transaction(async () => {
        /* Read again inside the write: a hold recorded in between refuses it too. */
        if (await held()) throw new InvitationHeldError()
        /* Closed first: of two acceptances at once, the second finds it closed and writes nothing. */
        if ((await invitations().close(row.orgId, row.id, { status: 'accepted', by: userId, at })) !== 'closed') {
          const now = await invitations().byTokenHash(tokenHash)
          return { result: now === null ? ('not_found' as const) : (acceptanceRefusal(now, { emailHash, now: at }) ?? 'used') }
        }
        if ((await store.memberships.list(row.orgId, { userId })).length > 0) throw new InvitationMemberError()
        const membership = await store.memberships.insert(row.orgId, { userId, role, mfaRequired: roleRequiresMfa(role) })
        await event(row.orgId, { subjectType: 'invitation', subjectId: row.id, kind: INVITATION_EVENT.accepted, actor: userId, summary: `Invitation accepted: ${role}`, payload: { role, membershipId: membership.id }, at })
        await event(row.orgId, { subjectType: 'membership', subjectId: membership.id, kind: 'membership.added', actor: userId, summary: 'Member added', payload: { role, invitationId: row.id }, at })
        return { result: 'accepted' as const, orgId: row.orgId, role, membershipId: membership.id }
      }).catch((error: unknown) => {
        /* Already a member: nothing was written (the close is taken back with the rest). */
        if (error instanceof InvitationMemberError) return { result: 'already_member' as const }
        if (error instanceof InvitationHeldError) return { result: 'unavailable' as const }
        throw error
      })
    },
  }
}

/** Thrown inside the acceptance's transaction so its close is taken back. */
class InvitationMemberError extends Error {
  constructor() {
    super('Already a member')
    this.name = 'InvitationMemberError'
  }
}

/** Thrown inside a resend's transaction when the new invitation finds every seat taken, so the old one's close is taken back. */
class InvitationSenderError extends Error {
  constructor() {
    super('The sender may not send this invitation')
  }
}

class InvitationSeatsError extends Error {
  constructor() {
    super('Every seat is taken')
    this.name = 'InvitationSeatsError'
  }
}

/** Thrown inside the acceptance's transaction when the organisation is held. */
class InvitationHeldError extends Error {
  constructor() {
    super('Organisation held')
    this.name = 'InvitationHeldError'
  }
}
