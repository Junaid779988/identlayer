/**
 * In-memory Store for the `local` data mode, with optional JSON file
 * persistence. It enforces the same three rules as the database is meant to
 * (see ./store.ts), so the app behaves the same in both modes.
 *
 * node:fs is imported only when a path is given, so the module can be loaded
 * anywhere. Rows are copied on the way in and on the way out: changing a
 * returned object never changes the store.
 */
import { randomUUID } from 'node:crypto'
import { appendEvent, redactForRole, verifyChain, type EventRecord } from './events'
import { callerSeesOfficerOnly, type Caller } from './roles'
import { mayDecideFor, type DeciderFacts } from './deciders'
import { HELD_OUTCOMES, HoldRefusedError, registerLocalStatusHolds, statusNeedsDecision, StatusNeedsDecisionError, type HoldWriter, type LocalStatusHolds, type StatusHoldRow } from './status-holds'
import { holdsSeat, invitationsSentBy, invitationState, mayInvite, maySendInvitation, registerLocalInvitations, senderWithdrawal, type InvitationRow, type InvitationsPort, type SenderWithdrawalReason } from './invitations'
import { hashCanonical } from './hash'
import { countryListShapeOk, CountryListShapeError } from '../engine/countries'
import { isArrangementRole } from '../sectors/types'
import { dubaiDateOfInstant } from './dubai-date'
import { isIsoDate } from './jobs'
import { approvedRowId, OFFICER_APPROVAL_EVENT, officerApprovalState, waitingOfficerUploads } from './account'
import {
  assertEmergencyGrantShape,
  EMERGENCY_ACCESS_GRANTED_EVENT,
  EMERGENCY_ACCESS_GRANTED_SUMMARY,
  EmergencyAccessHeldError,
  EmergencyAccessRefusedError,
  emergencyGrantedPayloadHash,
  emergencyGrantsOverlap,
  liveEmergencyGrant,
  mayHoldEmergencyAccess,
  type EmergencyAccessRow,
} from './emergency-access'
import {
  DecisionRefusedError,
  IssuedFileRefusedError,
  SHARE_WITHDRAWN_EVENT,
  RenditionSubjectError,
  RENDITION_SUBJECT_KIND,
  ShareRefusedError,
  ShareWithdrawnError,
  type ShareRefusal,
  OfficerApprovalCheckedError,
  InspectionZipExistsError,
  OfficerApprovalWaitingError,
  providerScreeningIsStale,
  ReportAccessError,
  ReportFiledError,
  ReportTriggerTakenError,
  LegalHoldRecordError,
  ExpectedPaymentMethodsWrittenError,
  ArrangementRecordError,
  RowNotFoundError,
  StaleProviderScreeningError,
  type AccessLogRow,
  type AppendOnlyCollection,
  type DecisionRow,
  type IssuedFileRow,
  type LegalHoldRow,
  type ManagedAssignmentRow,
  type MembershipRow,
  type MutableCollection,
  type OfficerApprovalRow,
  type OrganisationRow,
  type ReportRow,
  type RiskAssessmentRow,
  type ReportFilingRow,
  type ScreeningRow,
  type ShareRow,
  type DealRow,
  type PartyRow,
  type ReadableCollection,
  type Store,
  type StoreWhere,
} from './store'

export const LOCAL_STORE_VERSION = 1

export interface LocalStoreOptions {
  /** JSON file to load from and save to. Without it nothing touches the disk. */
  path?: string
  /** Clock. Defaults to the system clock. */
  now?: () => Date
  /** Id generator. Defaults to a random UUID. */
  newId?: () => string
}

type AnyRow = Record<string, unknown>

interface LocalStoreFile {
  version: number
  collections: Record<string, AnyRow[]>
}

const ORG_SCOPED = [
  'memberships',
  'managedAssignments',
  'officerApprovals',
  'parties',
  'partyLinks',
  'deals',
  'dealParties',
  'payments',
  'links',
  'verifications',
  'screenings',
  'matchDecisions',
  'sourceOfFunds',
  'riskAssessments',
  'enhancedChecks',
  'decisions',
  'reports',
  'reportFilings',
  'files',
  'shares',
  'accessLog',
  'retentionEvents',
  'legalHolds',
  'emergencyAccess',
] as const
/* statusHolds is not a Store collection: it is read through ./status-holds.ts only (officer-only, as public.status_holds). */
/* invitations is not a Store collection either: the server reads and writes it through ./invitations.ts (as app.invitations). */
const ALL_COLLECTIONS = ['organisations', 'events', 'statusHolds', 'invitations', ...ORG_SCOPED] as const

/** Runs `fn` so that its writes commit together or not at all. */
export type LocalAtomically = <T>(fn: () => Promise<T>) => Promise<T>

const TRANSACTIONS = new WeakMap<Store, LocalAtomically>()

/**
 * The local store's transaction, or null for any other store (the Postgres
 * store has its own, `atomically` in packages/db).
 *
 * Inside `fn` every write of this store, through any wrapper around it, is
 * kept in memory and written to the file once `fn` succeeds. When `fn` throws,
 * every row and event it wrote is taken back. Writes from outside `fn` (other
 * requests) wait until it ends, and so does a second transaction, so what is
 * taken back is exactly what `fn` wrote. Reads are not held: another request
 * may read a row `fn` later takes back. Nested calls join the outer one.
 */
export function localStoreAtomically(store: Store): LocalAtomically | null {
  return TRANSACTIONS.get(store) ?? null
}

function copy<T>(value: T): T {
  return structuredClone(value)
}

function matches(row: AnyRow, where: Record<string, unknown> | undefined): boolean {
  if (where === undefined) return true
  for (const [key, value] of Object.entries(where)) {
    if (value !== undefined && row[key] !== value) return false
  }
  return true
}

export async function createLocalStore(options: LocalStoreOptions = {}): Promise<Store> {
  const now = options.now ?? (() => new Date())
  const newId = options.newId ?? randomUUID
  const data: Record<string, AnyRow[]> = {}
  for (const name of ALL_COLLECTIONS) data[name] = []

  /* Transactions (localStoreAtomically). Loaded here, not at import, so the module can be loaded anywhere. */
  const { AsyncLocalStorage } = await import('node:async_hooks')
  const inside = new AsyncLocalStorage<symbol>()
  let open: { token: symbol; done: Promise<void> } | null = null
  /** What a write from outside the open transaction waits for, or null when it may write now. Every write checks it with no await before it changes anything. */
  function blockedBy(): Promise<void> | null {
    if (open === null || inside.getStore() === open.token) return null
    return open.done
  }
  function inTransaction(): boolean {
    return open !== null && inside.getStore() === open.token
  }

  /* Persistence */

  const path = options.path
  let writes: Promise<void> = Promise.resolve()
  if (path !== undefined) {
    const fs = await import('node:fs/promises')
    let text: string | null = null
    try {
      /* The data file is chosen at run time, so a bundler must not trace it (Turbopack would include the whole project). */
      text = await fs.readFile(/*turbopackIgnore: true*/ path, 'utf8')
    } catch (error) {
      if ((error as { code?: string }).code !== 'ENOENT') throw error
    }
    if (text !== null && text.trim().length > 0) {
      const file = JSON.parse(text) as LocalStoreFile
      if (file.version !== LOCAL_STORE_VERSION) throw new Error('The local store file has an unknown version')
      for (const name of ALL_COLLECTIONS) data[name] = file.collections[name] ?? []
      const orgIds = new Set(rows('events').map((event) => String(event['orgId'])))
      for (const orgId of orgIds) {
        const check = verifyChain(eventsOf(orgId))
        if (!check.ok) {
          throw new Error(`The event chain in the local store file is broken at index ${String(check.firstBrokenIndex)}`)
        }
      }
    }
  }

  function save(): Promise<void> {
    /* Inside a transaction the file is written once, when it commits. */
    if (path === undefined || inTransaction()) return Promise.resolve()
    const file: LocalStoreFile = { version: LOCAL_STORE_VERSION, collections: copy(data) }
    const next = writes.then(async () => {
      const fs = await import('node:fs/promises')
      const temp = `${path}.tmp`
      await fs.writeFile(/*turbopackIgnore: true*/ temp, JSON.stringify(file, null, 2), 'utf8')
      await fs.rename(/*turbopackIgnore: true*/ temp, path)
    })
    /* A failed write must not block every later write, but the caller of this one still sees it. */
    writes = next.catch(() => undefined)
    return next
  }

  /* Row helpers */

  function rows(name: string): AnyRow[] {
    const list = data[name]
    if (list === undefined) throw new Error(`Unknown collection ${name}`)
    return list
  }

  function eventsOf(orgId: string): EventRecord[] {
    return (rows('events') as unknown as EventRecord[]).filter((event) => event.orgId === orgId).sort((a, b) => a.seq - b.seq)
  }

  function find(name: string, orgId: string, id: string): AnyRow | undefined {
    return rows(name).find((row) => row['id'] === id && row['orgId'] === orgId)
  }

  function listRows<T>(name: string, orgId: string, where?: StoreWhere<T>): T[] {
    return rows(name)
      .filter((row) => row['orgId'] === orgId && matches(row, where as Record<string, unknown> | undefined))
      .map((row) => copy(row) as unknown as T)
  }

  /** Adds the row now, with no await, and returns it. The caller saves. */
  function insertNow(name: string, orgId: string, input: object, forced: Record<string, unknown> = {}): AnyRow {
    const { id, ...rest } = copy(input) as AnyRow
    const rowId = typeof id === 'string' && id.length > 0 ? id : newId()
    if (rows(name).some((row) => row['id'] === rowId)) throw new Error(`A row with this id already exists in ${name}`)
    /* forced is set by this store only, never by the caller's input, so it may fix createdAt to an instant already read (one clock reading per row). */
    const row: AnyRow = { ...rest, createdAt: now().toISOString(), ...forced, id: rowId, orgId }
    rows(name).push(row)
    return row
  }

  async function addRow<T>(name: string, orgId: string, input: object, forced: Record<string, unknown> = {}): Promise<T> {
    for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
    const row = insertNow(name, orgId, input, forced)
    await save()
    return copy(row) as unknown as T
  }

  async function patchRow<T>(name: string, orgId: string, id: string, patch: object): Promise<T> {
    for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
    const row = find(name, orgId, id)
    if (row === undefined) throw new RowNotFoundError(name)
    const { id: _id, orgId: _orgId, createdAt: _createdAt, ...changes } = copy(patch) as AnyRow
    /* A field passed as undefined means "leave it alone", as it does in the database client. */
    for (const [key, value] of Object.entries(changes)) {
      if (value !== undefined) row[key] = value
    }
    await save()
    return copy(row) as unknown as T
  }

  /* Holds kept off the status (./status-holds.ts, app.keep_hold_off_status in the database) */

  const HOLD_KIND: Readonly<Record<string, 'deal' | 'party'>> = { deals: 'deal', parties: 'party' }

  function holdOf(kind: 'deal' | 'party', id: string): AnyRow | undefined {
    return rows('statusHolds').find((row) => row['subjectType'] === kind && row['subjectId'] === id)
  }

  function placeHold(kind: 'deal' | 'party', orgId: string, id: string): void {
    if (holdOf(kind, id) !== undefined) return
    rows('statusHolds').push({ id: newId(), orgId, subjectType: kind, subjectId: id, createdAt: now().toISOString() })
  }

  function endHold(kind: 'deal' | 'party', id: string): void {
    const list = rows('statusHolds')
    const index = list.findIndex((row) => row['subjectType'] === kind && row['subjectId'] === id)
    if (index !== -1) list.splice(index, 1)
  }

  /** The row as the server and those who read decisions see it (app.status_as_seen). */
  function seen(name: string, row: AnyRow): AnyRow {
    const kind = HOLD_KIND[name]
    if (kind === undefined || holdOf(kind, String(row['id'])) === undefined) return row
    return { ...row, status: 'on_hold' }
  }

  /**
   * The kind of the latest decision recorded on a deal or party, or null
   * (app.latest_decision: newest first; among decisions written at the same
   * moment, the one written last).
   */
  function latestDecision(orgId: string, kind: 'deal' | 'party', id: string): string | null {
    let latest: AnyRow | undefined
    for (const row of rows('decisions')) {
      if (row['orgId'] !== orgId || row['subjectType'] !== kind || row['subjectId'] !== id) continue
      if (latest === undefined || String(row['createdAt']) >= String(latest['createdAt'])) latest = row
    }
    return latest === undefined ? null : String(latest['decision'])
  }

  /** app.status_needs_decision for the local store: refuses a visible word the latest decision does not allow. */
  function checkStatusNeedsDecision(orgId: string, kind: 'deal' | 'party', id: string | null, wanted: unknown): void {
    if (typeof wanted !== 'string') return
    const refusal = statusNeedsDecision(wanted, id === null ? null : latestDecision(orgId, kind, id))
    if (refusal !== null) throw new StatusNeedsDecisionError(refusal)
  }

  /** A file written before holds were kept apart: its `on_hold` statuses become holds, as the migration moved them. */
  function moveStoredHolds(): void {
    for (const [name, kind] of Object.entries(HOLD_KIND)) {
      for (const row of rows(name)) {
        if (row['status'] !== 'on_hold') continue
        placeHold(kind, String(row['orgId']), String(row['id']))
        row['status'] = 'with_compliance'
      }
    }
  }

  function heldReadable<T>(name: 'deals' | 'parties', view: 'seen' | 'stored'): ReadableCollection<T> {
    const shown = (row: AnyRow): AnyRow => (view === 'seen' ? seen(name, row) : row)
    return {
      async get(orgId, id) {
        const row = find(name, orgId, id)
        return row === undefined ? null : (copy(shown(row)) as unknown as T)
      },
      async list(orgId, where) {
        return rows(name)
          .filter((row) => row['orgId'] === orgId)
          .map(shown)
          .filter((row) => matches(row, where as Record<string, unknown> | undefined))
          .map((row) => copy(row) as unknown as T)
      },
    }
  }

  /**
   * A deal or party collection under the hold rules for `writer`. The check
   * and the write happen with no await between them, so the hold and the row
   * change together.
   */
  function heldMutable<T>(name: 'deals' | 'parties', writer: HoldWriter): MutableCollection<T> {
    const kind = HOLD_KIND[name] as 'deal' | 'party'
    const view = writer === 'other' ? 'stored' : 'seen'
    const shown = (row: AnyRow): T => copy(view === 'seen' ? seen(name, row) : row) as unknown as T
    return {
      ...heldReadable<T>(name, view),
      async insert(orgId, input) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const holds = (input as { status?: unknown }).status === 'on_hold'
        if (holds && writer === 'other') throw new HoldRefusedError()
        if (name === 'parties') checkBeneficiaryClass({ kind: (input as { kind?: unknown }).kind }, input as AnyRow)
        /* A new row has no decisions: an outcome word is refused, as the database's after trigger refuses it. */
        checkStatusNeedsDecision(orgId, kind, typeof (input as { id?: unknown }).id === 'string' ? String((input as { id: string }).id) : null, holds ? 'with_compliance' : (input as { status?: unknown }).status)
        const row = insertNow(name, orgId, input, holds ? { status: 'with_compliance' } : {})
        if (holds) placeHold(kind, orgId, String(row['id']))
        await save()
        return shown(row)
      },
      async update(orgId, id, patch) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const row = find(name, orgId, id)
        if (row === undefined) throw new RowNotFoundError(name)
        const status = (patch as { status?: unknown }).status
        const changes: AnyRow = { ...(copy(patch) as AnyRow) }
        delete changes['id']
        delete changes['orgId']
        delete changes['createdAt']
        if (status === 'on_hold') {
          if (writer === 'other') throw new HoldRefusedError()
          changes['status'] = HELD_OUTCOMES.includes(String(row['status'])) ? 'with_compliance' : row['status']
        } else if (status === 'exited' && writer === 'other' && row['status'] !== 'exited') {
          throw new HoldRefusedError()
        }
        /* Written once, for every writer, as app.deals_expected_payment_methods_once in the database. */
        if (name === 'deals' && changes['expectedPaymentMethods'] !== undefined && JSON.stringify(changes['expectedPaymentMethods']) !== JSON.stringify(row['expectedPaymentMethods'] ?? [])) {
          throw new ExpectedPaymentMethodsWrittenError()
        }
        /* Written once, on a trust only, as app.parties_beneficiary_class_once in the database (trusts pass). */
        if (name === 'parties') checkBeneficiaryClass(row, changes)
        /* app.status_needs_decision runs on the visible word, and only when it changes (new.status = old.status skips it). */
        if (changes['status'] !== undefined && changes['status'] !== row['status']) checkStatusNeedsDecision(orgId, kind, id, changes['status'])
        /* A field passed as undefined means "leave it alone", as it does in the database client. */
        for (const [key, value] of Object.entries(changes)) {
          if (value !== undefined) row[key] = value
        }
        if (status === 'on_hold') placeHold(kind, orgId, id)
        else if (status !== undefined && writer !== 'other') endHold(kind, id)
        await save()
        return shown(row)
      },
      async remove(orgId, id) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        /*
         * Review, 10 December 2026. Nobody signed in deletes a deal or party
         * in the database (no delete policy), so someone who may not decide
         * is refused whether or not a hold exists: refusing only a held one
         * would tell an agent it is held. And a held record always has its
         * decision against it, which app.reject_delete_with_evidence refuses
         * to delete for everyone, the server included, so the hold can never
         * be dropped with the row.
         */
        if (writer === 'other') throw new HoldRefusedError()
        const list = rows(name)
        const index = list.findIndex((row) => row['id'] === id && row['orgId'] === orgId)
        if (index === -1) throw new RowNotFoundError(name)
        if (holdOf(kind, id) !== undefined) throw new Error(`This ${kind} is held by compliance and cannot be removed`)
        list.splice(index, 1)
        await save()
      },
    }
  }

  function readable<T>(name: string) {
    return {
      async get(orgId: string, id: string): Promise<T | null> {
        const row = find(name, orgId, id)
        return row === undefined ? null : (copy(row) as unknown as T)
      },
      async list(orgId: string, where?: StoreWhere<T>): Promise<T[]> {
        return listRows<T>(name, orgId, where)
      },
    }
  }

  /* The records of a trust (trusts pass): app.parties_beneficiary_class_once and app.party_links_arrangement_roles in the database. */
  function checkBeneficiaryClass(row: AnyRow, changes: AnyRow): void {
    const before = row['beneficiaryClass'] ?? null
    if (changes['kind'] !== undefined && changes['kind'] !== 'legal_arrangement' && before !== null) throw new ArrangementRecordError('A class of beneficiaries is recorded only for a trust or similar arrangement')
    const wanted = changes['beneficiaryClass']
    if (wanted === undefined) return
    /* Any second write, even in the same words, is refused: two sends at once must not both pass (as app.parties_beneficiary_class_once). */
    if (before !== null) throw new ArrangementRecordError('The class of beneficiaries is recorded once')
    const kind = changes['kind'] ?? row['kind']
    if (wanted !== null && kind !== 'legal_arrangement') throw new ArrangementRecordError('A class of beneficiaries is recorded only for a trust or similar arrangement')
    if (wanted !== null && (typeof wanted !== 'string' || wanted.trim().length < 1 || wanted.length > 500)) throw new ArrangementRecordError('A class of beneficiaries is 1 to 500 characters')
  }

  function checkArrangementRole(orgId: string, row: AnyRow): void {
    if (!isArrangementRole(String(row['role']))) return
    const parent = find('parties', orgId, String(row['parentPartyId']))
    if (parent === undefined || parent['kind'] !== 'legal_arrangement') throw new ArrangementRecordError('A trustee, settlor, beneficiary or protector is recorded only beneath a trust or similar arrangement')
  }

  function mutable<T>(name: string): MutableCollection<T> {
    if (name === 'partyLinks') {
      return {
        ...readable<T>(name),
        insert: async (orgId, row) => {
          checkArrangementRole(orgId, row as AnyRow)
          return addRow<T>(name, orgId, row)
        },
        update: async (orgId, id, patch) => {
          const current = find(name, orgId, id)
          if (current !== undefined) checkArrangementRole(orgId, { ...current, ...Object.fromEntries(Object.entries(patch as AnyRow).filter(([, value]) => value !== undefined)) })
          return patchRow<T>(name, orgId, id, patch)
        },
        remove: mutableRemove(name),
      }
    }
    if (name === 'managedAssignments') {
      return {
        ...readable<T>(name),
        insert: (orgId, row) => addRow<T>(name, orgId, row),
        update: async (orgId, id, patch) => {
          /* The plan recorded with an assignment is never changed (app.managed_assignments_plan_once in the database). */
          const wanted = (patch as AnyRow)['clientPlan']
          const current = find(name, orgId, id)
          if (wanted !== undefined && current !== undefined && wanted !== (current['clientPlan'] ?? null)) throw new Error('The plan recorded with an assignment is never changed')
          return patchRow<T>(name, orgId, id, patch)
        },
        remove: mutableRemove(name),
      }
    }
    return {
      ...readable<T>(name),
      insert: (orgId, row) => addRow<T>(name, orgId, row),
      update: (orgId, id, patch) => patchRow<T>(name, orgId, id, patch),
      remove: mutableRemove(name),
    }
  }

  function mutableRemove(name: string) {
    return async (orgId: string, id: string): Promise<void> => {
      for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
      const list = rows(name)
      const index = list.findIndex((row) => row['id'] === id && row['orgId'] === orgId)
      if (index === -1) throw new RowNotFoundError(name)
      list.splice(index, 1)
      await save()
    }
  }

  function appendOnly<T>(name: string): AppendOnlyCollection<T> {
    return {
      ...readable<T>(name),
      append: (orgId, row) => addRow<T>(name, orgId, row),
    }
  }

  /* Access rules */

  function assignment(caller: Caller, targetOrgId: string): ManagedAssignmentRow | undefined {
    return (rows('managedAssignments') as unknown as ManagedAssignmentRow[]).find(
      (row) => row.orgId === caller.orgId && row.clientOrgId === targetOrgId && row.userId === caller.userId,
    )
  }

  /**
   * The caller as the store's own data confirms it, or null.
   * A caller object is only a claim. It counts when the store holds a
   * membership for that user, in that organisation, with that role. When the
   * organisation itself is on record, its stored type replaces the claimed
   * one, so nobody can pass as a brokerage or a managed service by saying so.
   */
  function confirmed(caller: Caller): Caller | null {
    const member = (rows('memberships') as unknown as MembershipRow[]).some(
      (row) => row.orgId === caller.orgId && row.userId === caller.userId && row.role === caller.role,
    )
    if (!member) return null
    const org = rows('organisations').find((row) => row['id'] === caller.orgId) as unknown as OrganisationRow | undefined
    return org === undefined ? caller : { ...caller, orgType: org.type }
  }

  function seesOfficerOnly(claimed: Caller, orgId: string): boolean {
    const caller = confirmed(claimed)
    if (caller === null) return false
    return callerSeesOfficerOnly(caller, orgId, assignment(caller, orgId) !== undefined)
  }

  function mayReadOrg(claimed: Caller, orgId: string): boolean {
    const caller = confirmed(claimed)
    if (caller === null) return false
    return caller.orgId === orgId || (caller.orgType === 'managed_service' && assignment(caller, orgId) !== undefined) || readsUnderEmergency(claimed, orgId)
  }

  /**
   * A platform admin with a live emergency access grant for the organisation,
   * at the store's own time: they may read its officer-only content, and
   * never write it (app.has_emergency_access in the database).
   */
  function readsUnderEmergency(claimed: Caller, orgId: string): boolean {
    const caller = confirmed(claimed)
    if (caller === null || !mayHoldEmergencyAccess(caller)) return false
    const grants = rows('emergencyAccess') as unknown as EmergencyAccessRow[]
    return liveEmergencyGrant(grants, caller.userId, orgId, now()) !== null
  }

  /** Reading officer-only content: the usual rule, or a live emergency grant. Writing never takes the second. */
  function readsOfficerOnly(claimed: Caller, orgId: string): boolean {
    return seesOfficerOnly(claimed, orgId) || readsUnderEmergency(claimed, orgId)
  }

  /**
   * app.can_decide (app.decides_for in the database): core decidersOf on the
   * store's own rows (writes pass, 11 December 2026). Before, this asked only
   * whether the caller held an officer or deputy role here or a named desk
   * assignment, so a former officer, an officer while a newer upload waits,
   * or a desk officer no accepted approval names could record a decision or
   * a filing here, though the app refused them (requireNamedOfficer).
   * Synchronous, so the check and the write it guards have no await between
   * them, as the database's lock (app.lock_deciders) keeps them together.
   */
  function mayDecide(claimed: Caller, orgId: string): boolean {
    const caller = confirmed(claimed)
    if (caller === null) return false
    /* An organisation not on record counts as the caller claims for their own, as confirmed() reads a caller. */
    const stored = rows('organisations').find((row) => row['id'] === orgId) as unknown as OrganisationRow | undefined
    const orgType = stored?.type ?? (caller.orgId === orgId ? caller.orgType : undefined)
    if (orgType === undefined) return false
    const memberships = rows('memberships') as unknown as MembershipRow[]
    const desks = new Map((rows('organisations') as unknown as OrganisationRow[]).filter((row) => row.type === 'managed_service').map((row) => [row.id, row]))
    const desk: Array<DeciderFacts['desk'][number]> = []
    for (const row of rows('managedAssignments') as unknown as ManagedAssignmentRow[]) {
      if (row.clientOrgId !== orgId || !desks.has(row.orgId)) continue
      for (const membership of memberships) {
        if (membership.orgId === row.orgId && membership.userId === row.userId) desk.push({ deskOrgId: row.orgId, userId: row.userId, deskRole: membership.role, namedAsOfficer: row.namedAsOfficer })
      }
    }
    const facts: DeciderFacts = {
      orgId,
      orgType,
      members: memberships.filter((row) => row.orgId === orgId).map((row) => ({ userId: row.userId, role: row.role })),
      desk,
      approval: officerApprovalState(listRows<OfficerApprovalRow>('officerApprovals', orgId)),
    }
    return mayDecideFor(facts, caller)
  }

  /** An issued file as the Store returns it: without `createdBy`, which the database writes and never reads back. */
  function withoutIssuer(row: AnyRow): IssuedFileRow {
    const { createdBy: _issuer, ...rest } = copy(row)
    return rest as unknown as IssuedFileRow
  }

  /**
   * Every share rule of the database besides the decider rule (shares pass,
   * 11 December 2026; ShareRefusedError in ./store.ts names each one's
   * source). Before, the local store wrote any share a decider sent. Read
   * with no await, so the caller checks and writes in one step. The order
   * of the checks is ours: the database answers a row that breaks two rules
   * with whichever it meets first.
   */
  function shareRefusal(orgId: string, row: { fileId?: unknown; toOrgId?: unknown; consentEventId?: unknown }): ShareRefusal | null {
    const file = typeof row.fileId === 'string' ? find('files', orgId, row.fileId) : undefined
    if (file === undefined || file['kind'] !== 'buyer_file') return 'not_a_buyer_file'
    const to = rows('organisations').find((org) => org['id'] === row.toOrgId) as unknown as OrganisationRow | undefined
    if (to === undefined || to.id === orgId || to.type !== 'developer') return 'not_a_developer'
    if (!developerConfirmed(to.id)) return 'developer_not_confirmed'
    const consent = row.consentEventId
    if (typeof consent !== 'string' || !eventsOf(orgId).some((event) => event.hash === consent || (event as unknown as AnyRow)['id'] === consent)) return 'consent_not_found'
    if (rows('shares').some((kept) => kept['fileId'] === file['id'] && kept['toOrgId'] === to.id)) return 'already_shared'
    return null
  }

  /**
   * As app.developer_confirmed (20261210254300_developer_confirmation.sql): a
   * developer made by sign-up (its organisation.created event's actor is
   * system:sign_up, SIGN_UP_ACTOR in the app's system-account.ts) counts only
   * once its chain holds organisation.developer_confirmed by an owner or admin
   * of a platform organisation. Any other developer counts.
   */
  function developerConfirmed(developerId: string): boolean {
    const chain = eventsOf(developerId)
    if (!chain.some((event) => event.kind === 'organisation.created' && event.actor === 'system:sign_up')) return true
    const platforms = new Set((rows('organisations') as unknown as OrganisationRow[]).filter((org) => org.type === 'platform').map((org) => org.id))
    const staff = new Set((rows('memberships') as unknown as MembershipRow[]).filter((m) => platforms.has(m.orgId) && (m.role === 'owner' || m.role === 'admin')).map((m) => m.userId))
    return chain.some((event) => event.kind === 'organisation.developer_confirmed' && staff.has(event.actor))
  }

  /** File kinds of the inspection pack, as INSPECTION_PACK_KIND and its ZIP (./inspection.ts), spelled here to keep the store free of that module. */
  const PACK_FILE_KINDS: readonly string[] = ['inspection_pack', 'inspection_pack_zip']

  /**
   * The brokerage's own owner, the one person besides a decider who exports
   * an inspection pack (app.owns_brokerage in the database; question 180).
   */
  function ownsBrokerage(claimed: Caller, orgId: string): boolean {
    const caller = confirmed(claimed)
    if (caller === null || caller.role !== 'owner' || caller.orgId !== orgId) return false
    const stored = rows('organisations').find((row) => row['id'] === orgId) as unknown as OrganisationRow | undefined
    return (stored?.type ?? caller.orgType) === 'brokerage'
  }

  const DECISION_KINDS: readonly string[] = ['proceed', 'proceed_after_enhanced_checks', 'decline', 'exit_relationship', 'hold']
  const DECISION_SUBJECTS: Readonly<Record<string, string>> = { deal: 'deals', party: 'parties' }

  /** `status: filed`, `filedBy` and `filedAt` are only ever set by reportFilings.append. */
  function assertNotFiling(row: { status?: unknown; filedBy?: unknown; filedAt?: unknown }): void {
    const sets = (value: unknown): boolean => value !== undefined && value !== null
    if (row.status === 'filed' || sets(row.filedBy) || sets(row.filedAt)) {
      throw new ReportFiledError('A report is marked as filed by recording a filing, not by editing it')
    }
  }

  /* Officer approval uploads of the organisation that wait for the platform's check (waitingOfficerUploads). */
  function waitingUploads(orgId: string): OfficerApprovalRow[] {
    const returned = new Set(eventsOf(orgId).filter((event) => event.kind.startsWith(OFFICER_APPROVAL_EVENT.returnedPrefix)).map((event) => event.subjectId))
    return waitingOfficerUploads(listRows<OfficerApprovalRow>('officerApprovals', orgId), returned)
  }

  /* The officer upload whose acceptance has this id (approvedRowId), if any. */
  function uploadAccepted(orgId: string, acceptanceId: string | undefined): OfficerApprovalRow | undefined {
    if (acceptanceId === undefined) return undefined
    return listRows<OfficerApprovalRow>('officerApprovals', orgId).find((upload) => upload.kind === 'officer' && upload.approvedAt === null && approvedRowId(upload.id) === acceptanceId)
  }

  function appendEventNow(orgId: string, event: Parameters<Store['events']['append']>[1]): EventRecord {
    const chain = eventsOf(orgId)
    const prev = chain[chain.length - 1] ?? null
    const record = appendEvent(prev, { ...copy(event), orgId, at: event.at ?? now().toISOString() })
    rows('events').push({ ...record })
    return record
  }

  /** Withdraws the pending invitations `userId` sent in `orgId`, each with its event. Synchronous: the caller saves. */
  function withdrawSentBy(orgId: string, userId: string, reason: SenderWithdrawalReason): void {
    const at = now()
    const sent = invitationsSentBy(rows('invitations') as unknown as InvitationRow[], orgId, userId, at) as unknown as AnyRow[]
    for (const row of sent) {
      row['status'] = 'withdrawn'
      row['closedAt'] = at.toISOString()
      row['closedBy'] = 'system:database'
      const role = String(row['role'])
      appendEventNow(orgId, {
        subjectType: 'invitation',
        subjectId: String(row['id']),
        kind: 'member.invitation_withdrawn',
        actor: 'system:database',
        summary: `Invitation withdrawn: ${role}`,
        payloadHash: hashCanonical({ reason, role }),
        officerOnly: false,
      })
    }
  }

  /* A file written before holds were kept apart is brought up to date once, here, after the helpers above exist. */
  moveStoredHolds()

  /* The store */

  const store: Store = {
    organisations: {
      async get(id) {
        const row = rows('organisations').find((org) => org['id'] === id)
        return row === undefined ? null : (copy(row) as unknown as OrganisationRow)
      },
      async list(where) {
        return rows('organisations')
          .filter((row) => matches(row, where as Record<string, unknown> | undefined))
          .map((row) => copy(row) as unknown as OrganisationRow)
      },
      async insert(input) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const { id, ...rest } = copy(input) as AnyRow
        const rowId = typeof id === 'string' && id.length > 0 ? id : newId()
        if (rows('organisations').some((row) => row['id'] === rowId)) throw new Error('An organisation with this id already exists')
        const row: AnyRow = { ...rest, id: rowId, createdAt: now().toISOString() }
        rows('organisations').push(row)
        await save()
        return copy(row) as unknown as OrganisationRow
      },
      async update(id, patch) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const row = rows('organisations').find((org) => org['id'] === id)
        if (row === undefined) throw new RowNotFoundError('organisations')
        const { id: _id, createdAt: _createdAt, ...changes } = copy(patch) as AnyRow
        Object.assign(row, changes)
        await save()
        return copy(row) as unknown as OrganisationRow
      },
    },
    /*
     * As app.memberships_withdraw_invitations in the database
     * (20261210281000_team_invitations_polish.sql): when an owner or admin
     * leaves or no longer holds either role, their pending invitations here
     * are withdrawn by system:database, each with its event, in the same step
     * as the membership change (no await between them).
     */
    memberships: {
      ...mutable<MembershipRow>('memberships'),
      async update(orgId, id, patch) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const row = find('memberships', orgId, id)
        if (row === undefined) throw new RowNotFoundError('memberships')
        const before = copy(row) as unknown as MembershipRow
        const { id: _id, orgId: _orgId, createdAt: _createdAt, ...changes } = copy(patch) as AnyRow
        for (const [key, value] of Object.entries(changes)) {
          if (value !== undefined) row[key] = value
        }
        const after = row as unknown as MembershipRow
        const reason = after.userId !== before.userId ? 'sender_left' : senderWithdrawal(before, after)
        if (reason !== null) withdrawSentBy(orgId, before.userId, reason)
        await save()
        return copy(row) as unknown as MembershipRow
      },
      async remove(orgId, id) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const list = rows('memberships')
        const index = list.findIndex((row) => row['id'] === id && row['orgId'] === orgId)
        if (index === -1) throw new RowNotFoundError('memberships')
        const [gone] = list.splice(index, 1) as unknown as MembershipRow[]
        if (gone !== undefined && senderWithdrawal(gone, null) !== null) withdrawSentBy(orgId, gone.userId, 'sender_left')
        await save()
      },
    },
    managedAssignments: mutable('managedAssignments'),
    /*
     * One upload waiting for the platform's check per organisation, as the
     * database's unique key (officer_approval_one_waiting). Checked and
     * written with no await between them, so two uploads at the same moment
     * cannot both pass.
     */
    officerApprovals: {
      ...readable<OfficerApprovalRow>('officerApprovals'),
      async append(orgId, row) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        if (row.kind === 'officer' && (row.approvedAt === null || row.approvedAt === undefined)) {
          if (waitingUploads(orgId).length > 0) throw new OfficerApprovalWaitingError()
        } else if (row.kind === 'officer') {
          /* The acceptance of an upload closes it once, as the database (IL006, 20261210180100_officer_approval_checked_once.sql). */
          const upload = uploadAccepted(orgId, row.id)
          if (upload !== undefined && !waitingUploads(orgId).some((waiting) => waiting.id === upload.id)) throw new OfficerApprovalCheckedError()
        }
        return addRow<OfficerApprovalRow>('officerApprovals', orgId, row)
      },
    },
    parties: heldMutable<PartyRow>('parties', 'server'),
    partyLinks: mutable('partyLinks'),
    deals: heldMutable<DealRow>('deals', 'server'),
    dealParties: mutable('dealParties'),
    payments: mutable('payments'),
    links: mutable('links'),
    verifications: mutable('verifications'),
    /*
     * A provider's answer older than one already kept for the same party and
     * list is refused (StaleProviderScreeningError), as the database's
     * screenings_provider_order trigger does. Checked and written with no
     * await between them.
     */
    screenings: {
      ...mutable<ScreeningRow>('screenings'),
      async insert(orgId, row) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const kept = listRows<ScreeningRow>('screenings', orgId, { partyId: row.partyId, listId: row.listId } as StoreWhere<ScreeningRow>)
        if (providerScreeningIsStale(kept, row.providerObservedAt)) throw new StaleProviderScreeningError()
        const added = insertNow('screenings', orgId, row, {})
        await save()
        return copy(added) as unknown as ScreeningRow
      },
    },
    matchDecisions: appendOnly('matchDecisions'),
    sourceOfFunds: mutable('sourceOfFunds'),
    riskAssessments: {
      ...readable<RiskAssessmentRow>('riskAssessments'),
      /* The database's shape check on country_list (risk_assessments_country_list_shape, 20261211170500_risk_country_list.sql), asked here too (ratings pass). */
      append: (orgId, row) => {
        if (!countryListShapeOk((row as { countryList?: unknown }).countryList)) return Promise.reject(new CountryListShapeError())
        return addRow<RiskAssessmentRow>('riskAssessments', orgId, row)
      },
    },
    enhancedChecks: mutable('enhancedChecks'),

    decisions: {
      ...readable<DecisionRow>('decisions'),
      async append(caller, orgId, row) {
        /*
         * The rule is read after the wait for another request's open write,
         * with no await before the row is added, as the database reads it
         * after app.lock_deciders (review of the store pass, 11 December
         * 2026). Before, it was read before addRow's wait, so a decider who
         * passed while a transaction was about to record a newer upload wrote
         * once it committed. The same in reports and reportFilings below.
         */
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        if (!mayDecide(caller, orgId)) throw new DecisionRefusedError()
        if (typeof row.reason !== 'string' || row.reason.trim().length === 0) {
          throw new DecisionRefusedError('A decision needs a written reason')
        }
        if (!DECISION_KINDS.includes(row.decision)) throw new DecisionRefusedError('This is not a decision the record knows')
        const subjects = Object.hasOwn(DECISION_SUBJECTS, row.subjectType) ? DECISION_SUBJECTS[row.subjectType] : undefined
        /* The subject has to be a deal or party of this same organisation, so a decision cannot be hung on another organisation's record. */
        if (subjects === undefined || find(subjects, orgId, row.subjectId) === undefined) {
          throw new DecisionRefusedError('A decision needs a deal or party of this organisation as its subject')
        }
        const added = insertNow('decisions', orgId, row, { officerUserId: caller.userId })
        await save()
        return copy(added) as unknown as DecisionRow
      },
    },

    reports: {
      async get(caller, orgId, id) {
        if (!readsOfficerOnly(caller, orgId)) return null
        const row = find('reports', orgId, id)
        return row === undefined ? null : (copy(row) as unknown as ReportRow)
      },
      async list(caller, orgId, where) {
        if (!readsOfficerOnly(caller, orgId)) return []
        return listRows<ReportRow>('reports', orgId, where)
      },
      async insert(caller, orgId, row) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        if (!seesOfficerOnly(caller, orgId)) throw new ReportAccessError()
        assertNotFiling(row)
        /* One report per trigger (reports_one_per_trigger in the database). Checked and written with no await between them. */
        const key = row.triggerKey ?? null
        if (key !== null && listRows<ReportRow>('reports', orgId).some((report) => (report.triggerKey ?? null) === key)) throw new ReportTriggerTakenError()
        const added = insertNow('reports', orgId, row)
        await save()
        return copy(added) as unknown as ReportRow
      },
      async update(caller, orgId, id, patch) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        if (!seesOfficerOnly(caller, orgId)) throw new ReportAccessError()
        assertNotFiling(patch)
        const current = find('reports', orgId, id)
        if (current !== undefined && current['status'] === 'filed') throw new ReportFiledError('A filed report cannot be changed')
        /* Marked ready only by someone who may decide now, as reports_update and app.reports_ready_by_decider in the database. */
        if (patch.status !== undefined && patch.status !== 'draft' && !mayDecide(caller, orgId)) throw new ReportAccessError()
        /* The trigger a draft was made for is fixed (app.reports_ready_by_decider). */
        if (current !== undefined && patch.triggerKey !== undefined && (patch.triggerKey ?? null) !== (current['triggerKey'] ?? null)) {
          throw new ReportFiledError('The trigger a report was drafted for cannot be changed')
        }
        return patchRow<ReportRow>('reports', orgId, id, patch)
      },
    },

    reportFilings: {
      async list(caller, orgId, where) {
        if (!readsOfficerOnly(caller, orgId)) return []
        return listRows<ReportFilingRow>('reportFilings', orgId, where)
      },
      async append(caller, orgId, row) {
        /* The filing and the report's new state are one write, and the rule is read after the wait: nothing waits between them. */
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        if (!seesOfficerOnly(caller, orgId)) throw new ReportAccessError()
        /* Owners can read reports, but marking one as filed is the officer's act (brief, section 2 rule 1 and section 14). */
        if (!mayDecide(caller, orgId)) throw new ReportFiledError('Only an officer or deputy officer can mark a report as filed')
        const report = find('reports', orgId, row.reportId)
        if (report === undefined) throw new RowNotFoundError('reports')
        if (typeof row.filedAt !== 'string' || Number.isNaN(Date.parse(row.filedAt))) {
          throw new ReportFiledError('A filing needs the time it was filed')
        }
        /*
         * filed_at is the moment the filing is recorded, on this store's clock,
         * whatever time is sent: the same rule as the database
         * (app.stamp_filed_at, 20261208100400_hardening.sql), so both modes
         * agree (parity pass, 10 December 2026; open question 194).
         */
        const filedAt = now().toISOString()
        /* The goAML day, as the database's check (goaml_filed_on, 20261210301000_goaml_filed_on.sql): a real date, not after the Dubai day of filed_at. */
        const goamlFiledOn = row.goamlFiledOn ?? null
        if (goamlFiledOn !== null && (!isIsoDate(goamlFiledOn) || goamlFiledOn > dubaiDateOfInstant(filedAt))) {
          throw new ReportFiledError('The day it was filed in goAML cannot be after the day the filing is recorded')
        }
        const filing = insertNow('reportFilings', orgId, row, { filedBy: caller.userId, filedAt, goamlFiledOn, createdAt: filedAt }) as unknown as ReportFilingRow
        report['status'] = 'filed'
        report['filedBy'] = filing.filedBy
        report['filedAt'] = filing.filedAt
        report['goamlReference'] = filing.goamlReference ?? report['goamlReference'] ?? null
        await save()
        return copy(filing)
      },
    },

    events: {
      async append(orgId, event) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        /* A return closes a waiting officer upload once, as the database (IL006). Checked and written with no await between them. */
        if (event.kind.startsWith(OFFICER_APPROVAL_EVENT.returnedPrefix)) {
          const upload = find('officerApprovals', orgId, event.subjectId) as unknown as OfficerApprovalRow | undefined
          if (upload !== undefined && upload.kind === 'officer' && upload.approvedAt === null && !waitingUploads(orgId).some((waiting) => waiting.id === upload.id)) {
            throw new OfficerApprovalCheckedError()
          }
        }
        /*
         * One withdrawal per share, as the database's unique index
         * events_one_share_withdrawal (20261211224000_one_share_withdrawal.sql;
         * shares pass, 11 December 2026). Only events about the share count,
         * as that index's predicate and app.share_withdrawn. Checked and written with no await
         * between them, so two withdrawals at once write one event.
         */
        if (event.kind === SHARE_WITHDRAWN_EVENT && event.subjectType === 'share' && eventsOf(orgId).some((kept) => kept.kind === SHARE_WITHDRAWN_EVENT && kept.subjectType === 'share' && kept.subjectId === event.subjectId)) {
          throw new ShareWithdrawnError()
        }
        const record = appendEventNow(orgId, event)
        await save()
        return record
      },
      async list(caller, orgId, where) {
        if (!mayReadOrg(caller, orgId)) return []
        const chain = eventsOf(orgId).filter((event) => matches(event as unknown as AnyRow, where as Record<string, unknown> | undefined))
        /* 'officer' and 'agent' stand for "sees officer-only content" and "does not". */
        return redactForRole(chain, readsOfficerOnly(caller, orgId) ? 'officer' : 'agent').map((event) => copy(event))
      },
      async verify(orgId) {
        return verifyChain(eventsOf(orgId))
      },
    },

    /*
     * One ZIP per inspection pack, as the database's unique index
     * files_one_zip_per_pack (20261210294500_one_zip_per_inspection_pack.sql).
     * Checked and written with no await between them, so two writes at the
     * same moment cannot both pass. The kind is INSPECTION_PACK_ZIP_KIND
     * (./inspection.ts), spelled here to keep the store free of that module.
     */
    files: {
      /* `createdBy` is kept on the stored row and never read back, as the database's created_by (postgres-store RawColumns). */
      async get(orgId: string, id: string): Promise<IssuedFileRow | null> {
        const row = find('files', orgId, id)
        return row === undefined ? null : withoutIssuer(row)
      },
      async list(orgId: string, where?: StoreWhere<IssuedFileRow>): Promise<IssuedFileRow[]> {
        return rows('files')
          .filter((row) => row['orgId'] === orgId && matches(row, where as Record<string, unknown> | undefined))
          .map((row) => withoutIssuer(row))
      },
      /*
       * Issued by someone who may decide now, as decisions.append, and as
       * the database since the review of the dbwrites pass
       * (app.files_pack_by_decider and files_insert,
       * 20261211193000_buyer_file_rows_by_decider.sql): a buyer file and its
       * PDF by the decider only, the inspection pack and its ZIP by the
       * decider or the brokerage's owner (question 180). Before, any caller
       * reached this write here, though the app asked requireNamedOfficer.
       * The rule is read after the wait, with no await before the write.
       */
      async append(caller, orgId, row) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const pack = PACK_FILE_KINDS.includes(row.kind)
        const decides = mayDecide(caller, orgId)
        if (!decides && !(pack && ownsBrokerage(caller, orgId))) throw new IssuedFileRefusedError()
        /*
         * A rendition is about a file of the kind it renders, in this
         * organisation: a buyer file's PDF about a buyer file, a pack's ZIP
         * about a pack, as app.files_rendition_subject (IL004, a BEFORE
         * INSERT trigger, so the database answers it before the owner's
         * policy below; 20261209150100_bound_store_coverage.sql). Shares
         * leftovers pass, 11 December 2026: before, the local store wrote a
         * ZIP about a buyer file or a PDF about a pack.
         */
        const renders = RENDITION_SUBJECT_KIND[row.kind]
        if (renders !== undefined) {
          const subject = find('files', orgId, row.subjectId)
          if (subject === undefined || subject['kind'] !== renders) throw new RenditionSubjectError()
        }
        /*
         * The owner's ZIP is for a pack the owner wrote, as files_insert asks
         * of a signed-in owner (app.is_own_pack,
         * 20261210270000_owner_inspection_pack.sql and
         * 20261211193000_buyer_file_rows_by_decider.sql): a ZIP added to an
         * officer's pack would take that pack's download away (shares pass,
         * 11 December 2026; before, the local store let the owner add one to
         * any pack).
         */
        if (!decides && row.kind === 'inspection_pack_zip') {
          const subject = find('files', orgId, row.subjectId)
          if (subject === undefined || subject['kind'] !== 'inspection_pack' || subject['createdBy'] !== caller.userId) throw new IssuedFileRefusedError()
        }
        if (row.kind === 'inspection_pack_zip' && rows('files').some((kept) => kept['orgId'] === orgId && kept['kind'] === 'inspection_pack_zip' && kept['subjectId'] === row.subjectId)) {
          throw new InspectionZipExistsError()
        }
        /* The person who issued it, as the database's created_by (the caller; files_insert asks created_by = auth.uid()). Whatever the row says is not taken. */
        const { createdBy: _ignored, ...clean } = row as typeof row & { createdBy?: unknown }
        const added = insertNow('files', orgId, clean, { createdBy: caller.userId })
        await save()
        return withoutIssuer(added)
      },
    },
    /*
     * A share is made by someone who may decide now, recorded as `sharedBy`
     * from the caller, as decisions.append records the officer, and as the
     * database (app.shares_by_decider and shares_insert,
     * 20261211193000_buyer_file_rows_by_decider.sql). Before, this was a plain
     * append-only table that took any `sharedBy`.
     */
    shares: {
      ...readable<ShareRow>('shares'),
      async append(caller, orgId, row) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        if (!mayDecide(caller, orgId)) throw new IssuedFileRefusedError()
        const refusal = shareRefusal(orgId, row)
        if (refusal !== null) throw new ShareRefusedError(refusal)
        const { sharedBy: _ignored, ...clean } = row as typeof row & { sharedBy?: unknown }
        const added = insertNow('shares', orgId, clean, { sharedBy: caller.userId })
        await save()
        return copy(added) as unknown as ShareRow
      },
    },
    accessLog: {
      ...readable<AccessLogRow>('accessLog'),
      async append(orgId, row) {
        /* As the database (app.access_log_emergency_guard): a read under emergency access is logged only by the grant's holder, while it is live. */
        if (typeof row.emergencyAccessId === 'string' && row.emergencyAccessId.length > 0) {
          const grant = find('emergencyAccess', orgId, row.emergencyAccessId) as unknown as EmergencyAccessRow | undefined
          if (grant === undefined || grant.platformUserId !== row.viewerUserId || liveEmergencyGrant([grant], row.viewerUserId, orgId, now()) === null) {
            throw new EmergencyAccessRefusedError('A read is logged under emergency access only by its holder while it lasts')
          }
        } else if (typeof row.storedPath === 'string' && row.storedPath.length > 0) {
          /* As the database (access_log_stored_path_alone, access_log_stored_path_guard): a path of the organisation's own officer document folder, named alone, read by a platform owner or admin from the platform organisation. */
          const reader = (rows('organisations') as unknown as OrganisationRow[]).find((org) => org.id === row.viewerOrgId)
          const member = (rows('memberships') as unknown as MembershipRow[]).some((m) => m.orgId === row.viewerOrgId && m.userId === row.viewerUserId && (m.role === 'owner' || m.role === 'admin'))
          if (row.fileId != null || row.subjectType != null || row.subjectId != null || !new RegExp(`^uploads/${orgId}/officer/[0-9a-f]{64}\\.(pdf|jpg|png)$`).test(row.storedPath) || reader?.type !== 'platform' || !member) {
            throw new EmergencyAccessRefusedError('Only the platform team is logged reading an unclaimed document')
          }
        } else if (row.fileId === null || row.fileId === undefined || row.subjectType != null || row.subjectId != null) {
          throw new EmergencyAccessRefusedError('An access log row is about a file, or a read under emergency access')
        }
        return addRow<AccessLogRow>('accessLog', orgId, row)
      },
    },
    retentionEvents: mutable('retentionEvents'),
    /*
     * A legal hold is evidence, as app.legal_holds_guard
     * (20261210210000_retention_and_jobs.sql) keeps it: never removed, placed
     * live, its placing never rewritten, released once with a reason (review
     * of the writes pass, 11 December 2026). Checked and written with no
     * await between them.
     */
    legalHolds: {
      ...readable<LegalHoldRow>('legalHolds'),
      async insert(orgId, row) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const extra = row as Partial<LegalHoldRow>
        if (row.releasedAt !== null || (extra.releasedBy ?? null) !== null || (extra.releaseReason ?? null) !== null) {
          throw new LegalHoldRecordError('A legal hold is placed live and released as a second step')
        }
        return addRow<LegalHoldRow>('legalHolds', orgId, row)
      },
      async update(orgId, id, patch) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const current = find('legalHolds', orgId, id) as unknown as LegalHoldRow | undefined
        if (current === undefined) throw new RowNotFoundError('legalHolds')
        if (current.releasedAt !== null) throw new LegalHoldRecordError('This legal hold is already released')
        for (const key of Object.keys(patch)) {
          if (key !== 'releasedAt' && key !== 'releasedBy' && key !== 'releaseReason') throw new LegalHoldRecordError('Only the release of a legal hold may be recorded')
        }
        const releasedAt = patch.releasedAt ?? null
        const releaseReason = typeof patch.releaseReason === 'string' ? patch.releaseReason.trim() : ''
        if (releasedAt === null || releaseReason.length === 0 || (patch.releasedBy ?? null) === null) {
          throw new LegalHoldRecordError('A release records when, by whom and why')
        }
        return patchRow<LegalHoldRow>('legalHolds', orgId, id, patch)
      },
      async remove() {
        throw new LegalHoldRecordError('A legal hold is never deleted')
      },
    },

    /* The database's checks on emergency_access, and its audit trigger, done here for the local mode. */
    emergencyAccess: {
      ...readable<EmergencyAccessRow>('emergencyAccess'),
      async append(orgId, row) {
        for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
        const memberships = rows('memberships') as unknown as MembershipRow[]
        const staff = memberships.some((member) => {
          if (member.userId !== row.platformUserId) return false
          const org = rows('organisations').find((item) => item['id'] === member.orgId) as unknown as OrganisationRow | undefined
          return org !== undefined && mayHoldEmergencyAccess({ orgType: org.type, role: member.role })
        })
        if (!staff) throw new EmergencyAccessRefusedError('Emergency access is for platform admins only')
        if (!rows('organisations').some((item) => item['id'] === orgId)) throw new RowNotFoundError('organisations')
        const grantedAt = now()
        assertEmergencyGrantShape(row, grantedAt)
        /*
         * One live grant per person per organisation, as the database's
         * exclusion constraint (emergency_access_one_live_grant). Checked and
         * written with no await between them, so two requests at the same
         * moment cannot both pass.
         */
        const period = { grantedAt: grantedAt.toISOString(), expiresAt: String(row.expiresAt) }
        const held = (rows('emergencyAccess') as unknown as EmergencyAccessRow[]).some(
          (other) => other.orgId === orgId && other.platformUserId === row.platformUserId && emergencyGrantsOverlap(other, period),
        )
        if (held) throw new EmergencyAccessHeldError()
        /* The grant and its event are one write, as the database's audit trigger makes them. */
        const grant = copy(insertNow('emergencyAccess', orgId, row, { grantedAt: grantedAt.toISOString() })) as unknown as EmergencyAccessRow
        appendEventNow(orgId, {
          subjectType: 'emergency_access',
          subjectId: grant.id,
          kind: EMERGENCY_ACCESS_GRANTED_EVENT,
          actor: grant.platformUserId,
          summary: EMERGENCY_ACCESS_GRANTED_SUMMARY,
          payloadHash: emergencyGrantedPayloadHash(grant),
          officerOnly: true,
          at: grant.grantedAt,
        })
        await save()
        return grant
      },
    },
  }

  async function atomically<T>(fn: () => Promise<T>): Promise<T> {
    if (inTransaction()) return fn()
    for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
    const token = Symbol('local transaction')
    let finish: () => void = () => undefined
    const done = new Promise<void>((resolve) => {
      finish = resolve
    })
    const before = copy(data)
    open = { token, done }
    try {
      const result = await inside.run(token, fn)
      /* Commit: the file gets the state as it stands now, then the writes that waited go on. */
      open = null
      const saved = save()
      finish()
      await saved
      return result
    } catch (error) {
      /* Roll back: nothing else wrote while this was open, so the state before it is the state to return to. */
      for (const name of ALL_COLLECTIONS) data[name] = before[name] ?? []
      throw error
    } finally {
      if (open !== null && open.token === token) open = null
      finish()
    }
  }
  TRANSACTIONS.set(store, atomically)
  const statusHolds: LocalStatusHolds = {
    stored: { parties: heldReadable<PartyRow>('parties', 'stored'), deals: heldReadable<DealRow>('deals', 'stored') },
    writes: (writer) => ({ parties: heldMutable<PartyRow>('parties', writer), deals: heldMutable<DealRow>('deals', writer) }),
    async list(orgId) {
      return rows('statusHolds')
        .filter((row) => row['orgId'] === orgId)
        .map((row) => copy(row) as unknown as StatusHoldRow)
    },
  }
  registerLocalStatusHolds(store, statusHolds)

  /*
   * Invitations (./invitations.ts). Each check and its write happen with no
   * await between them, after any open transaction of another request has
   * ended, so two invitations at once cannot both take the last seat and two
   * acceptances of one invitation cannot both close it.
   */
  const invitations: InvitationsPort = {
    async create(input, at) {
      for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
      const list = rows('invitations')
      for (const row of list) {
        if (row['orgId'] === input.orgId && row['status'] === 'pending' && invitationState(row as unknown as InvitationRow, at) === 'expired') {
          row['status'] = 'expired'
          row['closedAt'] = at.toISOString()
          row['closedBy'] = 'system:database'
        }
      }
      /* The sender may send it now, read in the same step as the write (app.invitations_sender_may_invite in the database). */
      if (!input.invitedBy.startsWith('system:')) {
        const sender = (rows('memberships') as unknown as MembershipRow[]).find((row) => row.orgId === input.orgId && row.userId === input.invitedBy && mayInvite(row.role))
        if (!maySendInvitation(sender?.role ?? null, input.role)) {
          await save()
          return { result: 'not_inviter' as const }
        }
      }
      const pending = list.filter((row) => row['orgId'] === input.orgId && holdsSeat(row as unknown as InvitationRow, at))
      if (pending.some((row) => row['emailHash'] === input.emailHash)) {
        await save()
        return { result: 'already_invited' as const }
      }
      const members = rows('memberships').filter((row) => row['orgId'] === input.orgId).length
      if (input.seatLimit !== null && members + pending.length >= input.seatLimit) {
        await save()
        return { result: 'seats_full' as const }
      }
      const row: InvitationRow = {
        id: typeof input.id === 'string' && input.id.length > 0 ? input.id : newId(),
        orgId: input.orgId,
        emailHash: input.emailHash,
        role: input.role,
        tokenHash: input.tokenHash,
        invitedBy: input.invitedBy,
        seatLimit: input.seatLimit,
        status: 'pending',
        createdAt: now().toISOString(),
        expiresAt: input.expiresAt,
        closedAt: null,
        closedBy: null,
      }
      if (list.some((existing) => existing['id'] === row.id || existing['tokenHash'] === row.tokenHash)) throw new Error('An invitation with this id or token already exists')
      list.push(copy(row) as unknown as AnyRow)
      await save()
      return { result: 'created' as const, invitation: row }
    },
    async list(orgId) {
      return rows('invitations')
        .filter((row) => row['orgId'] === orgId)
        .map((row) => copy(row) as unknown as InvitationRow)
    },
    async byTokenHash(tokenHash) {
      const found = rows('invitations').find((row) => row['tokenHash'] === tokenHash)
      return found === undefined ? null : (copy(found) as unknown as InvitationRow)
    },
    async close(orgId, id, change) {
      for (let wait = blockedBy(); wait !== null; wait = blockedBy()) await wait
      const row = rows('invitations').find((item) => item['id'] === id && item['orgId'] === orgId)
      if (row === undefined || invitationState(row as unknown as InvitationRow, change.at) !== 'pending') return 'not_pending'
      row['status'] = change.status
      row['closedAt'] = change.at.toISOString()
      row['closedBy'] = change.by
      await save()
      return 'closed'
    },
  }
  registerLocalInvitations(store, invitations)
  return store
}
