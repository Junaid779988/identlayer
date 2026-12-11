/**
 * Emergency access for platform staff (brief, section 5): "Platform admins
 * cannot read officer-only content except through a time-limited emergency
 * access flow. The flow requires a written reason and writes to the audit
 * log."
 *
 * What the brief says is built and enforced here and in both stores:
 *
 *  - Time-limited. A grant has an end set when it is taken, at most
 *    EMERGENCY_ACCESS_MAX_HOURS after it starts. It cannot be extended or
 *    changed: the rows are append-only, so more time is a new grant with a new
 *    reason. The 24 hour ceiling is the database's (emergency_access_is_time_limited
 *    in supabase/migrations/20261208100000_schema.sql), our own setting and
 *    not a rule (open question 106).
 *  - A written reason, at least EMERGENCY_REASON_MIN_LENGTH characters once
 *    trimmed, as the database checks.
 *  - The audit log. Taking a grant appends the officer-only event
 *    `emergency_access.granted` to the organisation's own chain (the database
 *    trigger emergency_access_audit; the local store does the same), and
 *    every read under it appends an access log row that names the grant and
 *    what was read (scopeStoreToEmergencyAccess below).
 *
 * What the brief does not say, and so is our reading, each logged in
 * docs/OPEN_QUESTIONS.md: nobody else approves a grant (question 107); a grant
 * reads and never writes; the organisation's owner and officers see it in
 * their audit view afterwards and are not told at the time (question 108).
 *
 * Who may read what during a grant follows no tipping off: the platform admin
 * holding it reads the organisation's officer-only content, read only, and
 * nobody else learns more than before. The grant, its reason and the reads
 * under it are officer-only: the organisation's officers and owner see them,
 * agents, viewers, admins, developers and link holders never do
 * (maskOfficerMaterial, ./officer-mask.ts).
 */
import { OrgAccessError } from './scoped-store'
import { hashCanonical } from './hash'
import type { Caller } from './roles'
import type {
  AccessLogRow,
  AppendOnlyCollection,
  MutableCollection,
  ReadableCollection,
  Store,
  StoreRow,
} from './store'

/** The longest grant, in hours. The database refuses anything longer. Our own setting (open question 106). */
export const EMERGENCY_ACCESS_MAX_HOURS = 24
/** The shortest reason, in characters once trimmed, as the database checks it. */
export const EMERGENCY_REASON_MIN_LENGTH = 10
/** The longest reason we accept. Our own limit, to keep the record readable. */
export const EMERGENCY_REASON_MAX_LENGTH = 500
/** The kind of the officer-only event a grant writes to the organisation's chain. */
export const EMERGENCY_ACCESS_GRANTED_EVENT = 'emergency_access.granted'
/** Its summary, word for word as the database trigger writes it. */
export const EMERGENCY_ACCESS_GRANTED_SUMMARY = 'Emergency access granted to a platform admin'

/** One grant: a platform admin may read one organisation's record, read only, until `expiresAt`. Append-only. */
export interface EmergencyAccessRow extends StoreRow {
  platformUserId: string
  reason: string
  /** Set by the store to the time it was written. A caller cannot backdate it. */
  grantedAt: string
  expiresAt: string
}

/** Thrown when a grant is refused by the store: not a platform admin, no real reason, or not time-limited as required. */
export class EmergencyAccessRefusedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EmergencyAccessRefusedError'
  }
}

/**
 * Thrown when the person already holds a grant for the organisation that
 * overlaps the new one: one live grant per person per organisation. The
 * database enforces it with an exclusion constraint
 * (emergency_access_one_live_grant, 20261210100000_one_live_emergency_grant.sql),
 * so two requests made at the same moment cannot both be granted. Not a
 * refusal of the person: the use-case answers `conflict`.
 */
export class EmergencyAccessHeldError extends Error {
  constructor(message = 'This person already holds emergency access to this organisation') {
    super(message)
    this.name = 'EmergencyAccessHeldError'
  }
}

/** Whether two grants' periods overlap, each from its start up to its end (the end exclusive, as tstzrange '[)'). */
export function emergencyGrantsOverlap(a: Pick<EmergencyAccessRow, 'grantedAt' | 'expiresAt'>, b: Pick<EmergencyAccessRow, 'grantedAt' | 'expiresAt'>): boolean {
  return Date.parse(a.grantedAt) < Date.parse(b.expiresAt) && Date.parse(b.grantedAt) < Date.parse(a.expiresAt)
}

export type EmergencyGrantStatus = 'live' | 'ended' | 'not_started'

/** Whether a grant is live at `at`: started, and not yet over. The end is exclusive, as in the database. */
export function emergencyGrantStatus(grant: Pick<EmergencyAccessRow, 'grantedAt' | 'expiresAt'>, at: Date | string): EmergencyGrantStatus {
  const now = typeof at === 'string' ? Date.parse(at) : at.getTime()
  if (Number.isNaN(now)) return 'ended'
  const from = Date.parse(grant.grantedAt)
  const to = Date.parse(grant.expiresAt)
  if (Number.isNaN(from) || Number.isNaN(to)) return 'ended'
  if (now < from) return 'not_started'
  return now < to ? 'live' : 'ended'
}

/** The live grant of this person for this organisation at `at`, or null. When there are several, the one that ends last. */
export function liveEmergencyGrant<T extends EmergencyAccessRow>(grants: readonly T[], userId: string, orgId: string, at: Date | string): T | null {
  const live = grants.filter((grant) => grant.platformUserId === userId && grant.orgId === orgId && emergencyGrantStatus(grant, at) === 'live')
  live.sort((a, b) => (a.expiresAt < b.expiresAt ? 1 : -1))
  return live[0] ?? null
}

/**
 * Characters a reader cannot see: white space, and the invisible and
 * zero-width characters the database strips in app.visible_length
 * (supabase/migrations/20261208100400_hardening.sql).
 */
const INVISIBLE = /[\s\u0085\u00a0\u00ad\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u3000\ufeff]/gu

/** How many characters of a text a reader can see, counted as the database counts them. */
export function emergencyVisibleLength(text: string): number {
  return [...text.replace(INVISIBLE, '')].length
}

/** Reasons a request for emergency access would be refused, empty when it is fine. */
export function emergencyRequestProblems(input: { reason: string; hours: number }): Array<'reason_too_short' | 'reason_too_long' | 'reason_one_line' | 'hours'> {
  const problems: Array<'reason_too_short' | 'reason_too_long' | 'reason_one_line' | 'hours'> = []
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (emergencyVisibleLength(reason) < EMERGENCY_REASON_MIN_LENGTH) problems.push('reason_too_short')
  if (reason.length > EMERGENCY_REASON_MAX_LENGTH) problems.push('reason_too_long')
  if (/[\r\n]/.test(reason)) problems.push('reason_one_line')
  if (!Number.isInteger(input.hours) || input.hours < 1 || input.hours > EMERGENCY_ACCESS_MAX_HOURS) problems.push('hours')
  return problems
}

/** When a grant taken at `from` for `hours` ends. */
export function emergencyGrantEnd(from: Date, hours: number): Date {
  return new Date(from.getTime() + hours * 60 * 60 * 1000)
}

/**
 * The checks the database makes on a new grant (constraint and triggers on
 * emergency_access), for the local store. `grantedAt` is the store's own
 * time. Throws EmergencyAccessRefusedError.
 */
export function assertEmergencyGrantShape(row: { reason?: unknown; expiresAt?: unknown }, grantedAt: Date): void {
  const reason = typeof row.reason === 'string' ? row.reason : ''
  if (emergencyVisibleLength(reason) < EMERGENCY_REASON_MIN_LENGTH) throw new EmergencyAccessRefusedError('Emergency access needs a written reason')
  const end = typeof row.expiresAt === 'string' ? Date.parse(row.expiresAt) : Number.NaN
  if (Number.isNaN(end)) throw new EmergencyAccessRefusedError('Emergency access needs an end')
  if (end <= grantedAt.getTime()) throw new EmergencyAccessRefusedError('Emergency access cannot already be over')
  if (end > grantedAt.getTime() + EMERGENCY_ACCESS_MAX_HOURS * 60 * 60 * 1000) throw new EmergencyAccessRefusedError('Emergency access cannot run longer than a day')
}

/** The payload hash of the granted event, as the database computes it (canonical JSON of id, end and reason). */
export function emergencyGrantedPayloadHash(grant: Pick<EmergencyAccessRow, 'id' | 'expiresAt' | 'reason'>): string {
  return hashCanonical({ emergencyAccessId: grant.id, expiresAt: grant.expiresAt, reason: grant.reason })
}

/** Whether a caller is platform staff who may hold a grant: owner or admin of a platform organisation. */
export function mayHoldEmergencyAccess(caller: Pick<Caller, 'orgType' | 'role'>): boolean {
  return caller.orgType === 'platform' && (caller.role === 'owner' || caller.role === 'admin')
}

/** True for an access log row written under emergency access. */
export function isEmergencyRead(row: Pick<AccessLogRow, 'emergencyAccessId'>): boolean {
  return typeof row.emergencyAccessId === 'string' && row.emergencyAccessId.length > 0
}

/* The store a grant opens ---------------------------------------------------- */

/** The subject name an access log row gives each collection, singular for one row and as named for a list. */
const SUBJECT_NAMES: Record<string, string> = {
  organisations: 'organisation',
  memberships: 'membership',
  managedAssignments: 'managed_assignment',
  officerApprovals: 'officer_approval',
  parties: 'party',
  partyLinks: 'party_link',
  deals: 'deal',
  dealParties: 'deal_party',
  payments: 'payment',
  links: 'link',
  verifications: 'verification',
  screenings: 'screening',
  matchDecisions: 'match_decision',
  sourceOfFunds: 'source_of_funds',
  riskAssessments: 'risk_assessment',
  enhancedChecks: 'enhanced_check',
  decisions: 'decision',
  reports: 'report',
  reportFilings: 'report_filing',
  events: 'event',
  files: 'file',
  shares: 'share',
  accessLog: 'access_log',
  retentionEvents: 'retention_event',
  legalHolds: 'legal_hold',
  emergencyAccess: 'emergency_access',
}

function listSubject(collection: string): string {
  return `${SUBJECT_NAMES[collection] ?? 'record'}_list`
}

export interface EmergencyStoreOptions {
  /** The clock every read is checked against. The app passes the time of the request. */
  now: () => Date
}

/**
 * The store a platform admin reads one organisation through while they hold
 * a live grant for it. Under it sits the bare store in local mode and the
 * admin's own row-level-security store in supabase mode, so in supabase mode
 * the database checks the grant a second time on every statement.
 *
 *  1. Only `orgId` can be read. Every other organisation reads as empty.
 *  2. Every read first finds a live grant of this person for `orgId` at
 *     `now()`, and confirms the person is platform staff in the store's own
 *     membership rows. Without both, every read is empty, exactly as if
 *     nothing were there: the end of a grant closes the next read, not the
 *     next page load.
 *  3. Nothing can be written: every insert, update, remove and append throws
 *     OrgAccessError. Reading is all a grant allows.
 *  4. Every read appends an access log row in the organisation's record that
 *     names the grant, what was read and, for one row, which. A read that
 *     cannot be logged is not returned.
 *  5. Reports, filings and the event list are read as the grant holder: the
 *     store underneath allows a platform admin to read them only with a live
 *     grant (local-store.ts, the Postgres store and app.has_emergency_access).
 */
export function scopeStoreToEmergencyAccess(store: Store, viewer: Caller, orgId: string, options: EmergencyStoreOptions): Store {
  async function staff(): Promise<boolean> {
    if (!mayHoldEmergencyAccess(viewer)) return false
    const own = await store.organisations.get(viewer.orgId)
    if (own === null || own.type !== 'platform') return false
    const rows = await store.memberships.list(viewer.orgId, { userId: viewer.userId })
    return rows.some((row) => row.role === viewer.role)
  }

  async function grant(target: string): Promise<EmergencyAccessRow | null> {
    if (target !== orgId || typeof target !== 'string' || target.length === 0) return null
    if (!(await staff())) return null
    const grants = await store.emergencyAccess.list(orgId, { platformUserId: viewer.userId })
    return liveEmergencyGrant(grants, viewer.userId, orgId, options.now())
  }

  async function log(live: EmergencyAccessRow, subjectType: string, subjectId: string | null): Promise<void> {
    await store.accessLog.append(orgId, {
      fileId: null,
      emergencyAccessId: live.id,
      subjectType,
      subjectId,
      viewerUserId: viewer.userId,
      viewerOrgId: viewer.orgId,
      at: options.now().toISOString(),
    })
  }

  function refuse(): never {
    throw new OrgAccessError()
  }

  function readable<T>(name: string, inner: ReadableCollection<T>): ReadableCollection<T> {
    return {
      async get(target, id) {
        const live = await grant(target)
        if (live === null) return null
        const row = await inner.get(target, id)
        await log(live, SUBJECT_NAMES[name] ?? 'record', row === null ? null : String((row as { id?: unknown }).id ?? id))
        return row
      },
      async list(target, where) {
        const live = await grant(target)
        if (live === null) return []
        const rows = await inner.list(target, where)
        await log(live, listSubject(name), null)
        return rows
      },
    }
  }

  function closedMutable<T>(name: string, inner: ReadableCollection<T>): MutableCollection<T> {
    return { ...readable(name, inner), insert: async () => refuse(), update: async () => refuse(), remove: async () => refuse() }
  }

  function closedAppend<T>(name: string, inner: ReadableCollection<T>): AppendOnlyCollection<T> {
    return { ...readable(name, inner), append: async () => refuse() }
  }

  return {
    organisations: {
      async get(id) {
        const live = await grant(id)
        if (live === null) return null
        const row = await store.organisations.get(id)
        await log(live, 'organisation', row === null ? null : row.id)
        return row
      },
      async list() {
        const live = await grant(orgId)
        if (live === null) return []
        const row = await store.organisations.get(orgId)
        await log(live, listSubject('organisations'), null)
        return row === null ? [] : [row]
      },
      insert: async () => refuse(),
      update: async () => refuse(),
    },
    memberships: closedMutable('memberships', store.memberships),
    managedAssignments: closedMutable('managedAssignments', store.managedAssignments),
    officerApprovals: closedAppend('officerApprovals', store.officerApprovals),
    parties: closedMutable('parties', store.parties),
    partyLinks: closedMutable('partyLinks', store.partyLinks),
    deals: closedMutable('deals', store.deals),
    dealParties: closedMutable('dealParties', store.dealParties),
    payments: closedMutable('payments', store.payments),
    links: closedMutable('links', store.links),
    verifications: closedMutable('verifications', store.verifications),
    screenings: closedMutable('screenings', store.screenings),
    matchDecisions: closedAppend('matchDecisions', store.matchDecisions),
    sourceOfFunds: closedMutable('sourceOfFunds', store.sourceOfFunds),
    riskAssessments: closedAppend('riskAssessments', store.riskAssessments),
    enhancedChecks: closedMutable('enhancedChecks', store.enhancedChecks),
    decisions: { ...readable('decisions', store.decisions), append: async () => refuse() },
    reports: {
      async get(_caller, target, id) {
        const live = await grant(target)
        if (live === null) return null
        const row = await store.reports.get(viewer, target, id)
        await log(live, 'report', row === null ? null : row.id)
        return row
      },
      async list(_caller, target, where) {
        const live = await grant(target)
        if (live === null) return []
        const rows = await store.reports.list(viewer, target, where)
        await log(live, listSubject('reports'), null)
        return rows
      },
      insert: async () => refuse(),
      update: async () => refuse(),
    },
    reportFilings: {
      async list(_caller, target, where) {
        const live = await grant(target)
        if (live === null) return []
        const rows = await store.reportFilings.list(viewer, target, where)
        await log(live, listSubject('reportFilings'), null)
        return rows
      },
      append: async () => refuse(),
    },
    events: {
      append: async () => refuse(),
      async list(_caller, target, where) {
        const live = await grant(target)
        if (live === null) return []
        const rows = await store.events.list(viewer, target, where)
        await log(live, listSubject('events'), null)
        return rows
      },
      async verify(target) {
        const live = await grant(target)
        if (live === null) refuse()
        await log(live, 'event_chain', null)
        return store.events.verify(target)
      },
    },
    files: { ...readable('files', store.files), append: async () => refuse() },
    shares: { ...readable('shares', store.shares), append: async () => refuse() },
    /*
     * The organisation's access log, without the reads other platform staff
     * made under their own grants (access_log_select in
     * 20261209140000_emergency_access_reads.sql): those are the
     * organisation's to see, and the reader's own.
     */
    accessLog: (() => {
      const own = (row: AccessLogRow | null) => row !== null && (!isEmergencyRead(row) || row.viewerUserId === viewer.userId)
      const inner: ReadableCollection<AccessLogRow> = {
        get: async (target, id) => {
          const row = await store.accessLog.get(target, id)
          return own(row) ? row : null
        },
        list: async (target, where) => (await store.accessLog.list(target, where)).filter(own),
      }
      return closedAppend('accessLog', inner)
    })(),
    retentionEvents: closedMutable('retentionEvents', store.retentionEvents),
    legalHolds: closedMutable('legalHolds', store.legalHolds),
    emergencyAccess: closedAppend('emergencyAccess', store.emergencyAccess),
  }
}
