/**
 * A Store bound to one signed-in caller.
 *
 * A bare Store (./store.ts) reads and writes whichever organisation it is
 * asked for. That is right for seeding, jobs and tests, and wrong for anything
 * that serves a person: an agent of one brokerage could pass another
 * brokerage's id and read its parties. In `supabase` mode row-level security
 * stops that. This wrapper is the same rule for the `local` mode and a second
 * line of defence in front of any Store.
 *
 * What it enforces on every call:
 *
 *  1. The caller is confirmed against the store's own membership rows: the
 *     user must hold the claimed role in the claimed organisation. Otherwise
 *     every read is empty and every write throws.
 *  2. An organisation id is accepted only when it is the caller's own, or the
 *     caller belongs to a managed service and has a managed assignment for it.
 *     Reads of any other organisation return null or an empty array, exactly
 *     as if nothing were there. Writes throw OrgAccessError.
 *  3. Viewers cannot write.
 *  4. Memberships, managed assignments, officer approvals and the organisation
 *     row itself are written only by an owner or admin of that organisation.
 *  5. A match decision, a legal hold, an event that records a decision
 *     (core eventKindDecides), every issued file (a buyer file, its PDF, the
 *     inspection pack and its ZIP) and every share are written only by
 *     someone core decidersOf names for the organisation now (the pack also
 *     by the brokerage's owner), and a match decision's `decidedBy` is set
 *     from the caller.
 *  6. Reports, report filings, decisions, issued files, shares and the event
 *     list use the bound caller. A caller passed as an argument is ignored.
 *  7. An issued file of another organisation can be read, and its access
 *     logged, only when a share row names the caller's organisation. The
 *     access log row always carries the caller as viewer.
 *  8. Over the local store, an officer's hold on a deal or party is kept off
 *     the status (./status-holds.ts): only those who read the organisation's
 *     decisions read `on_hold`, only someone who may decide places or ends a
 *     hold, as app.keep_hold_off_status and app.status_as_seen do in the
 *     database. Over any other store the database applies the rule itself.
 *
 * Decisions and reports keep their own stricter rules in the Store underneath.
 */
import { eventKindDecides, eventKindExportsPack, mayDecideFor, readDeciderFacts } from './deciders'
import { roleMayDecide, type Caller, type Role } from './roles'
import { HoldRefusedError, localStatusHolds, type HoldWriter } from './status-holds'
import type {
  AccessLogRow,
  AppendOnlyCollection,
  FilesCollection,
  DealRow,
  LegalHoldRow,
  MatchDecisionRow,
  MutableCollection,
  PartyRow,
  NewStoreRow,
  ReadableCollection,
  SharesCollection,
  Store,
} from './store'

/** Thrown when a caller writes to an organisation, or a collection, they have no right to. Says nothing about what exists. */
export class OrgAccessError extends Error {
  constructor() {
    super('Not permitted')
    this.name = 'OrgAccessError'
  }
}

type Access = 'none' | 'member' | 'assigned'

/** File kinds of the inspection pack (INSPECTION_PACK_KIND and its ZIP in the app). */
const PACK_FILE_KINDS: readonly string[] = ['inspection_pack', 'inspection_pack_zip']
type WriteRule = 'any' | 'admin' | 'officer'

/** Roles the owner may name directly, and that stay officer roles for signed-in people (20261210284000_team_polish_review.sql). */
const OFFICER_ROLES: readonly Role[] = ['officer', 'deputy_officer']
/** The roles an admin manages (memberships policies, 20261208100400_hardening.sql section 3). */
const ADMIN_MANAGES: readonly Role[] = ['agent', 'viewer']

export function scopeStoreToCaller(store: Store, caller: Caller): Store {
  async function confirmedMember(): Promise<boolean> {
    const rows = await store.memberships.list(caller.orgId, { userId: caller.userId })
    return rows.some((row) => row.role === caller.role)
  }

  async function access(orgId: string): Promise<Access> {
    if (typeof orgId !== 'string' || orgId.length === 0) return 'none'
    if (!(await confirmedMember())) return 'none'
    if (orgId === caller.orgId) return 'member'
    const ownOrg = await store.organisations.get(caller.orgId)
    const orgType = ownOrg === null ? caller.orgType : ownOrg.type
    if (orgType !== 'managed_service') return 'none'
    const assigned = await store.managedAssignments.list(caller.orgId, { clientOrgId: orgId, userId: caller.userId })
    return assigned.length > 0 ? 'assigned' : 'none'
  }

  async function mayRead(orgId: string): Promise<boolean> {
    return (await access(orgId)) !== 'none'
  }

  async function assertWrite(orgId: string, rule: WriteRule): Promise<void> {
    const level = await access(orgId)
    if (level === 'none' || caller.role === 'viewer') throw new OrgAccessError()
    if (rule === 'admin' && !(level === 'member' && (caller.role === 'owner' || caller.role === 'admin'))) throw new OrgAccessError()
    if (rule === 'officer' && !roleMayDecide(caller.role)) throw new OrgAccessError()
  }

  /** The roles of a brokerage that read its decisions, and so its holds (app.can_read_org). */
  const READS_HOLDS: readonly Role[] = ['owner', 'admin', 'officer', 'deputy_officer', 'viewer']

  /* An organisation not on record counts as the caller claims for their own, as the local store's confirmed() does. */
  async function brokerage(orgId: string): Promise<boolean> {
    const org = await store.organisations.get(orgId)
    if (org === null) return orgId === caller.orgId ? caller.orgType === 'brokerage' : true
    return org.type === 'brokerage'
  }

  /** app.can_read_org: a reader of the brokerage's decisions, or an officer of the managed service assigned to it. */
  async function readsHolds(orgId: string): Promise<boolean> {
    const level = await access(orgId)
    if (level === 'none' || !(await brokerage(orgId))) return false
    if (level === 'member') return READS_HOLDS.includes(caller.role)
    return roleMayDecide(caller.role)
  }

  /**
   * app.can_decide (app.decides_for, 20261211110000_deciders_follow_approval.sql):
   * core decidersOf on the store's own rows (writes pass, 11 December 2026).
   * Before, this asked only whether the caller held an officer or deputy
   * role here, or a named desk assignment, so a former officer, an officer
   * while a newer upload waits, or a desk officer no accepted approval names
   * passed it.
   */
  async function decidesFor(orgId: string): Promise<boolean> {
    const level = await access(orgId)
    if (level === 'none' || !roleMayDecide(caller.role) || !(await brokerage(orgId))) return false
    /* An organisation not on record counts as the caller claims for their own, as brokerage() does. */
    const facts = await readDeciderFacts(store, orgId, orgId === caller.orgId ? caller.orgType : undefined)
    if (facts === null) return false
    return mayDecideFor(facts, caller)
  }

  /** The brokerage's own owner: the one person besides a decider who exports an inspection pack (app.owns_brokerage; question 180). */
  async function ownsBrokerage(orgId: string): Promise<boolean> {
    return (await access(orgId)) === 'member' && caller.role === 'owner' && (await brokerage(orgId))
  }

  /** A write the decider rule guards: refused, saying nothing more, unless the caller may decide (or, for the pack, owns the brokerage). */
  async function assertDecides(orgId: string, ownerToo = false): Promise<void> {
    await assertWrite(orgId, 'any')
    if (await decidesFor(orgId)) return
    if (ownerToo && (await ownsBrokerage(orgId))) return
    throw new OrgAccessError()
  }

  const holds = localStatusHolds(store)

  /**
   * Deals and parties over the local store, under the hold rules (8 above).
   * Over any other store, the plain scoped collection.
   */
  function heldStatus<T extends PartyRow | DealRow>(
    inner: MutableCollection<T>,
    stored: ReadableCollection<T> | undefined,
    writes: ((writer: HoldWriter) => MutableCollection<T>) | undefined,
  ): MutableCollection<T> {
    if (stored === undefined || writes === undefined) return mutable(inner)
    const view = async (orgId: string): Promise<ReadableCollection<T>> => ((await readsHolds(orgId)) ? inner : stored)
    const writer = async (orgId: string): Promise<HoldWriter> => ((await decidesFor(orgId)) ? 'decider' : 'other')
    /* A row written by someone who reads holds but may not decide (an admin, a viewer) comes back as they read it. */
    const asRead = async (orgId: string, row: T, by: HoldWriter): Promise<T> =>
      by === 'other' && (await readsHolds(orgId)) ? ((await inner.get(orgId, row.id)) ?? row) : row
    const refused = (error: unknown): never => {
      throw error instanceof HoldRefusedError ? new OrgAccessError() : error
    }
    return {
      get: async (orgId, id) => ((await mayRead(orgId)) ? (await view(orgId)).get(orgId, id) : null),
      list: async (orgId, where) => ((await mayRead(orgId)) ? (await view(orgId)).list(orgId, where) : []),
      async insert(orgId, row) {
        await assertWrite(orgId, 'any')
        const by = await writer(orgId)
        return asRead(orgId, await writes(by).insert(orgId, row).catch(refused), by)
      },
      async update(orgId, id, patch) {
        await assertWrite(orgId, 'any')
        const by = await writer(orgId)
        return asRead(orgId, await writes(by).update(orgId, id, patch).catch(refused), by)
      },
      async remove(orgId, id) {
        await assertWrite(orgId, 'any')
        return writes(await writer(orgId)).remove(orgId, id).catch(refused)
      },
    }
  }

  function readable<T>(inner: ReadableCollection<T>): ReadableCollection<T> {
    return {
      get: async (orgId, id) => ((await mayRead(orgId)) ? inner.get(orgId, id) : null),
      list: async (orgId, where) => ((await mayRead(orgId)) ? inner.list(orgId, where) : []),
    }
  }

  function mutable<T>(inner: MutableCollection<T>, rule: WriteRule = 'any'): MutableCollection<T> {
    return {
      ...readable(inner),
      async insert(orgId, row) {
        await assertWrite(orgId, rule)
        return inner.insert(orgId, row)
      },
      async update(orgId, id, patch) {
        await assertWrite(orgId, rule)
        return inner.update(orgId, id, patch)
      },
      async remove(orgId, id) {
        await assertWrite(orgId, rule)
        return inner.remove(orgId, id)
      },
    }
  }

  function appendOnly<T>(inner: AppendOnlyCollection<T>, rule: WriteRule = 'any'): AppendOnlyCollection<T> {
    return {
      ...readable(inner),
      async append(orgId, row) {
        await assertWrite(orgId, rule)
        return inner.append(orgId, row)
      },
    }
  }

  /**
   * True when a share row of `orgId` gives the file to the caller's
   * organisation and the share has not been withdrawn. A withdrawal is a
   * `file.share_withdrawn` event about the share (withdrawBuyerFileShare), read
   * as a member of the sharing organisation. As in the database
   * (app.file_shared_with_me).
   *
   * Over a store bound to the person (supabase mode) the sharing organisation
   * is not visible to the caller at all: there the database itself has
   * already left a withdrawn share out of the rows above, so they are the
   * shares that stand. Over the bare store (local mode) the organisation is
   * visible, and with nobody in it to read as, the share counts as withdrawn.
   */
  async function sharedWithCaller(orgId: string, fileId: string): Promise<boolean> {
    if (!(await confirmedMember())) return false
    const shares = await store.shares.list(orgId, { fileId, toOrgId: caller.orgId })
    if (shares.length === 0) return false
    const org = await store.organisations.get(orgId)
    if (org === null) return true
    const member = (await store.memberships.list(orgId))[0]
    if (member === undefined) return false
    const reader: Caller = { userId: member.userId, orgId, role: member.role, orgType: org.type }
    const withdrawn = new Set((await store.events.list(reader, orgId, { subjectType: 'share', kind: 'file.share_withdrawn' })).map((event) => event.subjectId))
    return shares.some((share) => !withdrawn.has(share.id))
  }

  /*
   * A buyer file and its PDF by the decider, the inspection pack and its ZIP
   * also by the brokerage's owner (files_pack_by_decider and files_insert in
   * the database, 20261211193000_buyer_file_rows_by_decider.sql), always as
   * the bound caller: a caller passed as an argument is ignored (6 above).
   */
  const files: FilesCollection = {
    ...readable(store.files),
    async append(_caller, orgId, row) {
      await assertDecides(orgId, PACK_FILE_KINDS.includes(row.kind))
      return store.files.append(caller, orgId, row)
    },
    async get(orgId, id) {
      if ((await mayRead(orgId)) || (await sharedWithCaller(orgId, id))) return store.files.get(orgId, id)
      return null
    },
  }

  /* Shared by the decider, in the bound caller's name (app.shares_by_decider, shares_insert). */
  const shares: SharesCollection = {
    ...readable(store.shares),
    async append(_caller, orgId, row) {
      await assertDecides(orgId)
      return store.shares.append(caller, orgId, row)
    },
  }

  const accessLog: AppendOnlyCollection<AccessLogRow> = {
    ...readable(store.accessLog),
    async append(orgId, row) {
      /* A read under emergency access is logged only through scopeStoreToEmergencyAccess (./emergency-access.ts). */
      if (row.fileId === null || row.emergencyAccessId != null || row.subjectType != null || row.subjectId != null) throw new OrgAccessError()
      const own = (await access(orgId)) !== 'none'
      if (!own && !(await sharedWithCaller(orgId, row.fileId))) throw new OrgAccessError()
      return store.accessLog.append(orgId, { ...row, viewerUserId: caller.userId, viewerOrgId: caller.orgId })
    },
  }

  const matchDecisions: AppendOnlyCollection<MatchDecisionRow> = {
    ...readable(store.matchDecisions),
    async append(orgId, row: NewStoreRow<MatchDecisionRow>) {
      await assertDecides(orgId)
      return store.matchDecisions.append(orgId, { ...row, decidedBy: caller.userId })
    },
  }

  return {
    organisations: {
      get: async (id) => ((await mayRead(id)) ? store.organisations.get(id) : null),
      async list(where) {
        const all = await store.organisations.list(where)
        const visible = []
        for (const org of all) if (await mayRead(org.id)) visible.push(org)
        return visible
      },
      async insert() {
        throw new OrgAccessError()
      },
      async update(id, patch) {
        await assertWrite(id, 'admin')
        return store.organisations.update(id, patch)
      },
    },
    /*
     * As the memberships policies and triggers in the database
     * (20261208100400_hardening.sql section 3, 20261210281000_team_invitations_polish.sql,
     * 20261210284000_team_polish_review.sql): signed in, the owner inserts an
     * officer or deputy only (people join as admin, agent or viewer by
     * invitation, open question 153) and never turns an officer role into
     * another; an admin changes and removes agents and viewers only.
     */
    memberships: {
      ...readable(store.memberships),
      async insert(orgId, row) {
        await assertWrite(orgId, 'admin')
        if (caller.role !== 'owner' || !OFFICER_ROLES.includes(row.role)) throw new OrgAccessError()
        return store.memberships.insert(orgId, row)
      },
      async update(orgId, id, patch) {
        await assertWrite(orgId, 'admin')
        const current = await store.memberships.get(orgId, id)
        if (current === null) throw new OrgAccessError()
        const next = patch.role ?? current.role
        if (caller.role === 'owner') {
          if (OFFICER_ROLES.includes(current.role) && !OFFICER_ROLES.includes(next)) throw new OrgAccessError()
        } else if (!ADMIN_MANAGES.includes(current.role) || !ADMIN_MANAGES.includes(next)) {
          throw new OrgAccessError()
        }
        return store.memberships.update(orgId, id, patch)
      },
      async remove(orgId, id) {
        await assertWrite(orgId, 'admin')
        const current = await store.memberships.get(orgId, id)
        if (current === null) throw new OrgAccessError()
        if (caller.role !== 'owner' && !ADMIN_MANAGES.includes(current.role)) throw new OrgAccessError()
        return store.memberships.remove(orgId, id)
      },
    },
    managedAssignments: mutable(store.managedAssignments, 'admin'),
    officerApprovals: appendOnly(store.officerApprovals, 'admin'),
    parties: heldStatus(store.parties, holds?.stored.parties, holds ? (by) => holds.writes(by).parties : undefined),
    partyLinks: mutable(store.partyLinks),
    deals: heldStatus(store.deals, holds?.stored.deals, holds ? (by) => holds.writes(by).deals : undefined),
    dealParties: mutable(store.dealParties),
    payments: mutable(store.payments),
    links: mutable(store.links),
    verifications: mutable(store.verifications),
    screenings: mutable(store.screenings),
    matchDecisions,
    sourceOfFunds: mutable(store.sourceOfFunds),
    riskAssessments: appendOnly(store.riskAssessments),
    enhancedChecks: mutable(store.enhancedChecks),
    decisions: {
      ...readable(store.decisions),
      append: (_caller, orgId, row) => store.decisions.append(caller, orgId, row),
    },
    /*
     * Reads of reports, filings and the event list are closed for an
     * organisation the caller has no access to here, even when the store
     * underneath would answer: a platform admin with a live emergency grant
     * reads only through scopeStoreToEmergencyAccess, which logs every read.
     */
    reports: {
      get: async (_caller, orgId, id) => ((await mayRead(orgId)) ? store.reports.get(caller, orgId, id) : null),
      list: async (_caller, orgId, where) => ((await mayRead(orgId)) ? store.reports.list(caller, orgId, where) : []),
      insert: (_caller, orgId, row) => store.reports.insert(caller, orgId, row),
      update: (_caller, orgId, id, patch) => store.reports.update(caller, orgId, id, patch),
    },
    reportFilings: {
      list: async (_caller, orgId, where) => ((await mayRead(orgId)) ? store.reportFilings.list(caller, orgId, where) : []),
      append: (_caller, orgId, row) => store.reportFilings.append(caller, orgId, row),
    },
    events: {
      async append(orgId, event) {
        /* An event that records a decision, or the pack's export or download: as app.events_by_decider. */
        /* In the signed-in person's own name, as events_insert (actor = auth.uid()). */
        if ((eventKindDecides(event.kind) || eventKindExportsPack(event.kind)) && event.actor !== caller.userId) throw new OrgAccessError()
        if (eventKindDecides(event.kind)) await assertDecides(orgId)
        else if (eventKindExportsPack(event.kind)) await assertDecides(orgId, true)
        else await assertWrite(orgId, 'any')
        return store.events.append(orgId, event)
      },
      list: async (_caller, orgId, where) => ((await mayRead(orgId)) ? store.events.list(caller, orgId, where) : []),
      async verify(orgId) {
        if (!(await mayRead(orgId))) throw new OrgAccessError()
        return store.events.verify(orgId)
      },
    },
    files,
    shares,
    accessLog,
    retentionEvents: mutable(store.retentionEvents),
    /* Placed and released only by someone who may decide now (app.legal_holds_by_decider). */
    legalHolds: {
      ...readable(store.legalHolds),
      /* Placed in the signed-in person's own name (legal_holds_insert: placed_by = auth.uid()). */
      async insert(orgId, row) {
        await assertDecides(orgId)
        if (row.placedBy !== caller.userId) throw new OrgAccessError()
        return store.legalHolds.insert(orgId, row)
      },
      /* Released in the signed-in person's own name, whoever the patch names (app.legal_holds_guard sets released_by). */
      async update(orgId, id, patch) {
        await assertDecides(orgId)
        const named: Partial<LegalHoldRow> = patch.releasedAt !== undefined && patch.releasedAt !== null ? { releasedBy: caller.userId } : {}
        return store.legalHolds.update(orgId, id, { ...patch, ...named })
      },
      /* A legal hold is never deleted (app.legal_holds_guard, review of the writes pass). */
      async remove() {
        throw new OrgAccessError()
      },
    },
    /*
     * Grants are written only by the platform, through its own port on the
     * bare store. A member of the organisation reads them (the officer mask
     * hides them from anyone who may not see officer-only content); platform
     * staff are not members of the organisation, so they read none here.
     */
    emergencyAccess: {
      ...readable(store.emergencyAccess),
      append: async () => {
        throw new OrgAccessError()
      },
    },
  }
}
