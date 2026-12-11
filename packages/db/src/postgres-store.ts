/**
 * The Store (packages/core/src/platform/store.ts) on Postgres, for the
 * `supabase` data mode. It meets the same contract as the local store
 * (./contract.ts runs one suite against both), and the database enforces the
 * rules a second time underneath it (supabase/migrations):
 *
 *  - Every statement runs in its own transaction under a database role. The
 *    store's own identity is `service_role` (the server's key: row-level
 *    security is bypassed, the integrity triggers are not), or a signed-in
 *    person as `authenticated` with their user id and assurance level in the
 *    JWT claims, exactly as PostgREST would run it. Then row-level security
 *    decides what they see.
 *  - The methods that take a caller (reports, report filings, decisions and
 *    event lists) always run as that caller, so the database refuses
 *    officer-only rows to anyone who may not read them, whatever this code
 *    does. The store first confirms the caller against its own membership
 *    rows, as the local store does, so a refusal looks the same in both.
 *  - Append-only collections have no update and no remove here, and the
 *    database rejects update, delete and truncate on their tables for every
 *    role (IL001).
 *
 * Differences from the local store, all deliberate:
 *  - Ids must be uuids (the schema's keys). A get or list by an id that is not
 *    a uuid finds nothing; writing one throws.
 *  - Times of events, decisions and filings are the database's clock, not the
 *    `at` the caller passed: the event chain is computed by the database.
 *  - The database refuses some writes the local store accepts: a deal without
 *    an agent, a deal or party with evidence against it being removed, a
 *    filing without a goAML reference. (A share without consent, or breaking
 *    any other share rule, is refused by both since the shares pass.)
 */
import {
  appendEvent,
  callerSeesOfficerOnly,
  DecisionRefusedError,
  IssuedFileRefusedError,
  ShareRefusedError,
  ShareWithdrawnError,
  type ShareRefusal,
  EmergencyAccessHeldError,
  InspectionZipExistsError,
  RenditionSubjectError,
  OfficerApprovalWaitingError,
  ReportTriggerTakenError,
  OfficerApprovalCheckedError,
  EmergencyAccessRefusedError,
  mayHoldEmergencyAccess,
  ReportAccessError,
  ReportFiledError,
  API_CLIENT_USER_ID,
  mayDecideFor,
  officerApprovalState,
  roleMayDecide,
  RowNotFoundError,
  StaleProviderScreeningError,
  type AppendOnlyCollection,
  type Caller,
  type ChainCheck,
  type DeciderFacts,
  type ManagedAssignmentRow,
  type MembershipRow,
  type AccessLogRow,
  type DecisionRow,
  type IssuedFileRow,
  type ShareRow,
  type EmergencyAccessRow,
  type EventRecord,
  type MutableCollection,
  type OfficerApprovalRow,
  type OrganisationRow,
  type OrgType,
  type RedactedEvent,
  type ReportFilingRow,
  type ReportRow,
  type ScreeningRow,
  type Store,
} from '@identlayer/core'
import { isUuid, sqlState, type SqlClient, type SqlParam, type SqlTx } from './sql'
import { decode, encode, placeholder, selectExpression, TABLES, type Column, type Table, type TableName } from './tables'

/** Who the database sees. */
export type DbIdentity = { kind: 'service' } | { kind: 'user'; userId: string; aal: 'aal1' | 'aal2' }

export interface PostgresStoreOptions {
  /** Who generic reads and writes run as. Default: the service role. */
  identity?: DbIdentity
  /**
   * The assurance level to claim for a caller in the methods that take one.
   * The app only builds a caller after its own session check (src/server/auth),
   * which reads the level from Supabase Auth. Default: aal2.
   */
  callerAal?: (caller: Caller) => 'aal1' | 'aal2'
}

/** A write the database refused under one of its own rules (IL001 to IL005), or a constraint. */
export class DatabaseRuleError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'DatabaseRuleError'
    this.code = code
  }
}

/** A value the Postgres store cannot hold, such as an id that is not a uuid. */
export class StoreValueError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StoreValueError'
  }
}

const SERVICE: DbIdentity = { kind: 'service' }
const SHA256 = /^[0-9a-f]{64}$/
type AnyRow = Record<string, unknown>
/** Columns the schema has and the Store row does not, written but never read back (such as `created_by`). */
type RawColumns = ReadonlyArray<readonly [string, Column, unknown]>

/** A `YYYY-MM-DD` day that exists, as the local store reads one (core isIsoDate in platform/jobs.ts). */
function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

/**
 * The database's share rules besides the decider rule, read from its refusal
 * (shares pass, 11 December 2026; ShareRefusedError in core store.ts names
 * each rule's migration). Null for any other error.
 */
function shareRefusalOf(error: unknown): ShareRefusal | null {
  if (!(error instanceof DatabaseRuleError)) return null
  const { code, message } = error
  if (code === 'IL003') return /buyer file/i.test(message) ? 'not_a_buyer_file' : 'not_a_developer'
  if (code === 'IL004') return 'consent_not_found'
  if (code === 'IL002' && /not been confirmed/.test(message)) return 'developer_not_confirmed'
  if (code === '23505' && /shares_file_id_to_org_id_key/.test(message)) return 'already_shared'
  if (code === '23514') return /shares_name_their_consent/.test(message) ? 'consent_not_found' : /shares/.test(message) ? 'not_a_developer' : null
  if (code === '23503') {
    if (/shares_org_id_file_id_fkey/.test(message)) return 'not_a_buyer_file'
    if (/shares_to_org_id_fkey/.test(message)) return 'not_a_developer'
    if (/shares_org_id_consent_event_id_fkey/.test(message)) return 'consent_not_found'
  }
  return null
}

function translate(error: unknown, table: string): Error {
  const code = sqlState(error)
  const message = error instanceof Error ? error.message : String(error)
  if (code === '23505' && /_pkey/.test(message + String((error as { constraint?: unknown }).constraint ?? ''))) {
    return new Error(`A row with this id already exists in ${table}`)
  }
  if (code !== null && (code.startsWith('IL') || code === '42501' || code.startsWith('23'))) return new DatabaseRuleError(code, message)
  return error instanceof Error ? error : new Error(message)
}

/** Columns the database sets on insert, whatever is sent. Left out when a signed-in person writes the row. */
const STAMPED_BY_DATABASE: Partial<Record<TableName, readonly string[]>> = {
  matchDecisions: ['decidedAt'],
}

export function createPostgresStore(client: SqlClient, options: PostgresStoreOptions = {}): Store {
  const identity = options.identity ?? SERVICE
  const callerAal = options.callerAal ?? (() => 'aal2' as const)

  /* Running statements */

  async function run<T>(who: DbIdentity, fn: (tx: SqlTx) => Promise<T>): Promise<T> {
    return client.transaction(async (tx) => {
      if (who.kind === 'service') {
        await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`, [JSON.stringify({ role: 'service_role' })])
      } else {
        const claims = JSON.stringify({ sub: who.userId, role: 'authenticated', aal: who.aal })
        await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'authenticated', true)`, [claims])
      }
      return fn(tx)
    })
  }

  function asCaller(caller: Caller): DbIdentity {
    return { kind: 'user', userId: caller.userId, aal: callerAal(caller) }
  }

  /* SQL building */

  function columnsOf(name: TableName): Array<[string, Column]> {
    return Object.entries((TABLES[name] as Table).columns)
  }

  function selectList(name: TableName): string {
    const table = TABLES[name] as Table
    const parts = [`id::text as "id"`, selectExpression('createdAt', { col: 'created_at', kind: 'ts' })]
    if (table.orgColumn !== null) parts.push(`${table.orgColumn}::text as "orgId"`)
    for (const [field, column] of columnsOf(name)) {
      if (name === 'shares' && field === 'consentEventId') parts.push(`coalesce(consent_event_hash, consent_event_id::text) as "consentEventId"`)
      else if (name === 'deals' && field === 'agentUserId') parts.push(`case when api_client then '${API_CLIENT_USER_ID}' else agent_user_id::text end as "agentUserId"`)
      /* A hold is kept off the status column; only those who may read it get on_hold back (20261210200000_hold_kept_from_status.sql). */
      else if ((name === 'deals' || name === 'parties') && field === 'status') parts.push(`${heldStatus(name)} as "status"`)
      else parts.push(selectExpression(field, column))
    }
    return parts.join(', ')
  }

  /** The status as the caller may see it: `on_hold` when they may read the hold row under row-level security, the stored word otherwise. */
  function heldStatus(name: 'deals' | 'parties'): string {
    return `app.status_as_seen('${name === 'deals' ? 'deal' : 'party'}', ${name}.id, ${name}.status)`
  }

  function decodeRow<T>(name: TableName, raw: AnyRow): T {
    const table = TABLES[name] as Table
    const row: AnyRow = { id: raw['id'], createdAt: raw['createdAt'] }
    if (table.orgColumn !== null) row['orgId'] = raw['orgId']
    for (const [field, column] of columnsOf(name)) row[field] = decode(column, raw[field])
    return row as T
  }

  function columnFor(name: TableName, field: string): Column | null {
    if (field === 'id') return { col: 'id', kind: 'uuid' }
    if (field === 'createdAt') return { col: 'created_at', kind: 'ts' }
    const column = (TABLES[name] as Table).columns[field]
    return column ?? null
  }

  /**
   * The where clause for a list. Returns null when no row can match (a uuid
   * column compared with a value that is not a uuid), so the caller answers
   * with an empty list rather than an error, as the local store does.
   */
  function whereClause(name: TableName, orgId: string | null, where: AnyRow | undefined, params: SqlParam[]): string | null {
    const table = TABLES[name] as Table
    const clauses: string[] = []
    if (table.orgColumn !== null && orgId !== null) {
      if (!isUuid(orgId)) return null
      params.push(orgId)
      clauses.push(`${table.orgColumn} = $${params.length}::text::uuid`)
    }
    for (const [field, value] of Object.entries(where ?? {})) {
      if (value === undefined) continue
      if (field === 'orgId') {
        if (value !== orgId) return null
        continue
      }
      const column = columnFor(name, field)
      if (column === null) return null
      if (value === null) {
        clauses.push(`${column.col} is null`)
        continue
      }
      if (name === 'deals' && field === 'agentUserId' && value === API_CLIENT_USER_ID) {
        clauses.push('api_client')
        continue
      }
      if (column.kind === 'uuid' && !isUuid(value)) return null
      if ((name === 'deals' || name === 'parties') && field === 'status') {
        params.push(String(value))
        clauses.push(`${heldStatus(name)} = $${params.length}::text`)
        continue
      }
      if (name === 'riskAssessments' && field === 'subjectId') {
        params.push(isUuid(value) ? String(value).toLowerCase() : String(value))
        clauses.push(`subject_key = $${params.length}::text`)
        continue
      }
      if (name === 'shares' && field === 'consentEventId') {
        params.push(String(value))
        clauses.push(`coalesce(consent_event_hash, consent_event_id::text) = $${params.length}::text`)
        continue
      }
      params.push(encode(column, value))
      clauses.push(`${column.col} = ${placeholder(column, params.length)}`)
    }
    return clauses.length === 0 ? 'true' : clauses.join(' and ')
  }

  function requireUuid(value: unknown, what: string): string {
    if (!isUuid(value)) throw new StoreValueError(`${what} must be a uuid in the Postgres store`)
    return value.toLowerCase()
  }

  async function selectRows<T>(who: DbIdentity, name: TableName, orgId: string | null, where?: AnyRow): Promise<T[]> {
    const params: SqlParam[] = []
    const clause = whereClause(name, orgId, where, params)
    if (clause === null) return []
    const table = TABLES[name] as Table
    const rows = await run(who, (tx) => tx.query(`select ${selectList(name)} from public.${table.name} where ${clause} order by created_at, ${table.appendOrder ?? 'id'}`, params))
    return rows.map((row) => decodeRow<T>(name, row))
  }

  async function selectOne<T>(who: DbIdentity, name: TableName, orgId: string | null, id: string): Promise<T | null> {
    if (!isUuid(id)) return null
    const [row] = await selectRows<T>(who, name, orgId, { id })
    return row ?? null
  }

  /** Column names and placeholders for an insert of `input`. */
  /**
   * `asPerson`: the insert runs as a signed-in person. An empty value is then
   * left to the column's default rather than written, because a person holds
   * insert rights only on the columns they may set (a party's risk rating or
   * identity check reference is never theirs to write, even as null).
   */
  function insertParts(name: TableName, orgId: string | null, input: AnyRow, params: SqlParam[], forced: AnyRow = {}, raw: RawColumns = [], asPerson = false) {
    const table = TABLES[name] as Table
    const cols: string[] = []
    const values: string[] = []
    const add = (col: string, column: Column, value: unknown) => {
      params.push(encode(column, value))
      cols.push(col)
      values.push(placeholder(column, params.length))
    }
    const { id, ...rest } = { ...input, ...forced }
    if (id !== undefined && id !== null && id !== '') add('id', { col: 'id', kind: 'uuid' }, requireUuid(id, `${name}.id`))
    if (table.orgColumn !== null && orgId !== null) add(table.orgColumn, { col: table.orgColumn, kind: 'uuid' }, requireUuid(orgId, `${name}.orgId`))
    for (const [field, value] of Object.entries(rest)) {
      if (value === undefined || field === 'orgId' || field === 'createdAt') continue
      if (asPerson && value === null) continue
      /* The database stamps these itself (match_decisions_stamp); a person holds no insert right on them, and a value sent would be replaced anyway. */
      if (asPerson && STAMPED_BY_DATABASE[name]?.includes(field)) continue
      const column = (table.columns as Record<string, Column>)[field]
      if (column === undefined) continue
      if (name === 'deals' && field === 'agentUserId' && value === API_CLIENT_USER_ID) {
        /* A deal the API started has no agent row: it is the API client's (20261210140100_api_client_deals.sql). Nobody signed in may write this. */
        cols.push('api_client')
        values.push('true')
        continue
      }
      if (column.kind === 'uuid' && value !== null) requireUuid(value, `${name}.${field}`)
      if (name === 'riskAssessments' && field === 'subjectId') {
        /* A deal or party is a row (subject_id). A supplier file or a programme record names its subject in text (subject_ref). */
        if (isUuid(value)) add('subject_id', { col: 'subject_id', kind: 'uuid' }, String(value).toLowerCase())
        else add('subject_ref', { col: 'subject_ref', kind: 'text' }, value)
        continue
      }
      if (name === 'shares' && field === 'consentEventId') {
        if (value === null) continue
        if (SHA256.test(String(value))) add('consent_event_hash', { col: 'consent_event_hash', kind: 'text' }, value)
        else add('consent_event_id', { col: 'consent_event_id', kind: 'uuid' }, requireUuid(value, 'shares.consentEventId'))
        continue
      }
      add(column.col, column, value)
    }
    for (const [col, column, value] of raw) add(col, column, value)
    if (name === 'files') {
      /* The schema keeps what a file is about. A Store row says it through its kind: an inspection pack is about the organisation, a buyer file's PDF about the buyer file, a pack's ZIP about the pack, a buyer file about a party or a deal. */
      cols.push('subject_type')
      if (rest['kind'] === 'inspection_pack') {
        values.push(`'organisation'::public.file_subject_kind`)
      } else if (rest['kind'] === 'buyer_file_pdf' || rest['kind'] === 'inspection_pack_zip') {
        values.push(`'file'::public.file_subject_kind`)
      } else {
        params.push(isUuid(rest['subjectId']) ? String(rest['subjectId']) : null)
        values.push(`(case when exists (select 1 from public.parties p where p.id = $${params.length}::text::uuid) then 'party' else 'deal' end)::public.file_subject_kind`)
      }
    }
    return { cols, values }
  }

  async function insertRow<T>(who: DbIdentity, name: TableName, orgId: string | null, input: object, forced: AnyRow = {}, raw: RawColumns = []): Promise<T> {
    const params: SqlParam[] = []
    const { cols, values } = insertParts(name, orgId, input as AnyRow, params, forced, raw, who.kind === 'user')
    const table = TABLES[name] as Table
    try {
      const [row] = await run(who, (tx) =>
        tx.query(`insert into public.${table.name} (${cols.join(', ')}) values (${values.join(', ')}) returning ${selectList(name)}`, params),
      )
      if (row === undefined) throw new DatabaseRuleError('42501', 'Not permitted')
      return decodeRow<T>(name, row)
    } catch (error) {
      throw translate(error, name)
    }
  }

  async function updateRow<T>(who: DbIdentity, name: TableName, orgId: string | null, id: string, patch: object, allowed?: readonly string[]): Promise<T> {
    if (!isUuid(id) || (orgId !== null && !isUuid(orgId))) throw new RowNotFoundError(name)
    const table = TABLES[name] as Table
    const params: SqlParam[] = []
    const sets: string[] = []
    for (const [field, value] of Object.entries(patch as AnyRow)) {
      if (value === undefined || field === 'id' || field === 'orgId' || field === 'createdAt') continue
      if (allowed !== undefined && !allowed.includes(field)) continue
      const column = (table.columns as Record<string, Column>)[field]
      if (column === undefined) continue
      if (column.kind === 'uuid' && value !== null) requireUuid(value, `${name}.${field}`)
      params.push(encode(column, value))
      sets.push(`${column.col} = ${placeholder(column, params.length)}`)
    }
    params.push(id)
    let where = `id = $${params.length}::text::uuid`
    if (table.orgColumn !== null && orgId !== null) {
      params.push(orgId)
      where += ` and ${table.orgColumn} = $${params.length}::text::uuid`
    }
    /* A patch with nothing to change still answers with the row, or not found. */
    const statement =
      sets.length === 0
        ? `select ${selectList(name)} from public.${table.name} where ${where}`
        : `update public.${table.name} set ${sets.join(', ')} where ${where} returning ${selectList(name)}`
    try {
      const [row] = await run(who, (tx) => tx.query(statement, params))
      if (row === undefined) throw new RowNotFoundError(name)
      return decodeRow<T>(name, row)
    } catch (error) {
      if (error instanceof RowNotFoundError) throw error
      throw translate(error, name)
    }
  }

  async function deleteRow(who: DbIdentity, name: TableName, orgId: string, id: string): Promise<void> {
    if (!isUuid(id) || !isUuid(orgId)) throw new RowNotFoundError(name)
    const table = TABLES[name] as Table
    try {
      const rows = await run(who, (tx) =>
        tx.query(`delete from public.${table.name} where id = $1::text::uuid and ${table.orgColumn ?? 'id'} = $2::text::uuid returning id::text as id`, [id, orgId]),
      )
      if (rows.length === 0) throw new RowNotFoundError(name)
    } catch (error) {
      if (error instanceof RowNotFoundError) throw error
      throw translate(error, name)
    }
  }

  function readable<T>(name: TableName) {
    return {
      get: (orgId: string, id: string) => selectOne<T>(identity, name, orgId, id),
      list: (orgId: string, where?: Partial<T>) => selectRows<T>(identity, name, orgId, where as AnyRow | undefined),
    }
  }

  /** Tables whose insert policy names the person who wrote the row. */
  const CREATED_BY: ReadonlySet<TableName> = new Set<TableName>(['parties', 'links', 'officerApprovals', 'files'])
  function author(name: TableName): RawColumns {
    return identity.kind === 'user' && CREATED_BY.has(name) ? [['created_by', { col: 'created_by', kind: 'uuid' }, identity.userId]] : []
  }

  function mutable<T>(name: TableName): MutableCollection<T> {
    return {
      ...readable<T>(name),
      insert: (orgId, row) => insertRow<T>(identity, name, orgId, row, {}, author(name)),
      update: (orgId, id, patch) => updateRow<T>(identity, name, orgId, id, patch),
      remove: (orgId, id) => deleteRow(identity, name, orgId, id),
    }
  }

  function appendOnly<T>(name: TableName): AppendOnlyCollection<T> {
    return {
      ...readable<T>(name),
      append: (orgId, row) => insertRow<T>(identity, name, orgId, row, {}, author(name)),
    }
  }

  /* Access rules: the same as the local store, read from the database as the service role. */

  async function confirmed(caller: Caller): Promise<Caller | null> {
    if (!isUuid(caller.userId) || !isUuid(caller.orgId)) return null
    const rows = await run(SERVICE, (tx) =>
      tx.query(
        `select o.type::text as "orgType" from public.memberships m join public.organisations o on o.id = m.org_id
         where m.org_id = $1::text::uuid and m.user_id = $2::text::uuid and m.role::text = $3::text`,
        [caller.orgId, caller.userId, caller.role],
      ),
    )
    const [row] = rows
    if (row === undefined) return null
    return { ...caller, orgType: String(row['orgType']) as OrgType }
  }

  async function assignment(caller: Caller, targetOrgId: string): Promise<{ namedAsOfficer: boolean } | null> {
    if (!isUuid(targetOrgId)) return null
    const [row] = await run(SERVICE, (tx) =>
      tx.query(
        `select named_as_officer::text as "named" from public.managed_assignments
         where managed_org_id = $1::text::uuid and client_org_id = $2::text::uuid and user_id = $3::text::uuid`,
        [caller.orgId, targetOrgId, caller.userId],
      ),
    )
    return row === undefined ? null : { namedAsOfficer: row['named'] === 'true' }
  }

  async function seesOfficerOnly(claimed: Caller, orgId: string): Promise<boolean> {
    const caller = await confirmed(claimed)
    if (caller === null) return false
    return callerSeesOfficerOnly(caller, orgId, (await assignment(caller, orgId)) !== null)
  }

  async function mayReadOrg(claimed: Caller, orgId: string): Promise<boolean> {
    const caller = await confirmed(claimed)
    if (caller === null) return false
    return caller.orgId === orgId || (caller.orgType === 'managed_service' && (await assignment(caller, orgId)) !== null) || (await readsUnderEmergency(claimed, orgId))
  }

  /**
   * A platform admin with a live emergency access grant for the organisation,
   * by the database's clock: they may read its officer-only content and never
   * write it. The statements then run as the caller, so row-level security
   * (app.has_emergency_access) checks the grant again.
   */
  async function readsUnderEmergency(claimed: Caller, orgId: string): Promise<boolean> {
    if (!isUuid(orgId)) return false
    const caller = await confirmed(claimed)
    if (caller === null || !mayHoldEmergencyAccess(caller)) return false
    const [row] = await run(SERVICE, (tx) =>
      tx.query(
        `select 1 as live from public.emergency_access
         where org_id = $1::text::uuid and platform_user_id = $2::text::uuid
           and granted_at <= statement_timestamp() and expires_at > statement_timestamp()
         limit 1`,
        [orgId, caller.userId],
      ),
    )
    return row !== undefined
  }

  /** Reading officer-only content: the usual rule, or a live emergency grant. Writing never takes the second. */
  async function readsOfficerOnly(claimed: Caller, orgId: string): Promise<boolean> {
    return (await seesOfficerOnly(claimed, orgId)) || (await readsUnderEmergency(claimed, orgId))
  }

  /**
   * Whether the caller may decide for the organisation now: core decidersOf
   * (packages/core/src/platform/deciders.ts) on the rows as the service role
   * reads them, the same rows readDeciderFacts reads (dbwrites pass, 11
   * December 2026). Before, membership only: a former officer, an officer
   * while a newer upload waits, or a named desk officer no accepted approval
   * names passed this check and were refused only by the database. It is an
   * early refusal with the store's own errors; the database answers the rule
   * again under the organisation's lock (app.decides_for,
   * 20261211110000_deciders_follow_approval.sql) and stays authoritative.
   */
  async function mayDecide(claimed: Caller, orgId: string): Promise<boolean> {
    if (!isUuid(orgId)) return false
    const caller = await confirmed(claimed)
    if (caller === null || !roleMayDecide(caller.role)) return false
    const org = await selectOne<OrganisationRow>(SERVICE, 'organisations', null, orgId)
    if (org === null) return false
    const members = (await selectRows<MembershipRow>(SERVICE, 'memberships', orgId)).map((row) => ({ userId: row.userId, role: row.role }))
    const desk: Array<DeciderFacts['desk'][number]> = []
    for (const assignment of await selectRows<ManagedAssignmentRow>(SERVICE, 'managedAssignments', null, { clientOrgId: orgId })) {
      /* Only a managed service desk names an officer for a client, as readDeciderFacts reads them. */
      if ((await selectOne<OrganisationRow>(SERVICE, 'organisations', null, assignment.orgId))?.type !== 'managed_service') continue
      for (const membership of await selectRows<MembershipRow>(SERVICE, 'memberships', assignment.orgId, { userId: assignment.userId })) {
        desk.push({ deskOrgId: assignment.orgId, userId: assignment.userId, deskRole: membership.role, namedAsOfficer: assignment.namedAsOfficer })
      }
    }
    const approval = officerApprovalState(await selectRows<OfficerApprovalRow>(SERVICE, 'officerApprovals', orgId))
    return mayDecideFor({ orgId, orgType: org.type, members, desk, approval }, caller)
  }

  /** File kinds of the inspection pack (INSPECTION_PACK_KIND and its ZIP in core). */
  const PACK_FILE_KINDS: readonly string[] = ['inspection_pack', 'inspection_pack_zip']

  /** The brokerage's own owner, who may also export an inspection pack (app.owns_brokerage; question 180). */
  async function ownsBrokerage(claimed: Caller, orgId: string): Promise<boolean> {
    if (claimed.orgId !== orgId || claimed.role !== 'owner') return false
    const caller = await confirmed(claimed)
    return caller !== null && caller.orgType === 'brokerage'
  }

  const DECISION_KINDS: readonly string[] = ['proceed', 'proceed_after_enhanced_checks', 'decline', 'exit_relationship', 'hold']
  const DECISION_SUBJECTS: Readonly<Record<string, TableName>> = { deal: 'deals', party: 'parties' }
  const REPORT_UPDATABLE = ['type', 'dealId', 'partyId', 'status', 'triggerRuleId', 'dueAt', 'holdUntil', 'payload'] as const

  function assertNotFiling(row: { status?: unknown; filedBy?: unknown; filedAt?: unknown }): void {
    const sets = (value: unknown): boolean => value !== undefined && value !== null
    if (row.status === 'filed' || sets(row.filedBy) || sets(row.filedAt)) {
      throw new ReportFiledError('A report is marked as filed by recording a filing, not by editing it')
    }
  }

  /* Events */

  const EVENT_SELECT = `org_id::text as "orgId", seq::text as "seq", subject_type as "subjectType", subject_id::text as "subjectId", kind, actor, summary,
    payload_hash as "payloadHash", officer_only::text as "officerOnly", prev_hash as "prevHash", hash,
    to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "at"`

  function eventRecord(raw: AnyRow): EventRecord {
    return {
      orgId: String(raw['orgId']),
      seq: Number(raw['seq']),
      subjectType: String(raw['subjectType']),
      subjectId: String(raw['subjectId']),
      kind: String(raw['kind']),
      actor: String(raw['actor']),
      summary: String(raw['summary']),
      payloadHash: String(raw['payloadHash']),
      at: String(raw['at']),
      officerOnly: raw['officerOnly'] === 'true',
      prevHash: String(raw['prevHash']),
      hash: String(raw['hash']),
    }
  }

  function matchesWhere(event: AnyRow, where: AnyRow | undefined): boolean {
    for (const [key, value] of Object.entries(where ?? {})) {
      if (value !== undefined && event[key] !== value) return false
    }
    return true
  }

  /* The store */

  const store: Store = {
    organisations: {
      get: (id) => selectOne<OrganisationRow>(identity, 'organisations', null, id),
      list: (where) => selectRows<OrganisationRow>(identity, 'organisations', null, where as AnyRow | undefined),
      insert: (row) => insertRow<OrganisationRow>(identity, 'organisations', null, row),
      update: (id, patch) => updateRow<OrganisationRow>(identity, 'organisations', null, id, patch),
    },
    memberships: mutable('memberships'),
    managedAssignments: mutable('managedAssignments'),
    officerApprovals: {
      ...appendOnly<OfficerApprovalRow>('officerApprovals'),
      /* One upload waiting for its check per organisation (officer_approval_one_waiting, 20261210170000_one_waiting_officer_approval.sql). */
      async append(orgId, row) {
        try {
          return await insertRow<OfficerApprovalRow>(identity, 'officerApprovals', orgId, row, {}, author('officerApprovals'))
        } catch (error) {
          if (error instanceof DatabaseRuleError && error.code === '23505' && /officer_approval_one_waiting/.test(error.message)) throw new OfficerApprovalWaitingError()
          /* The acceptance of an upload another check already closed (20261210180100_officer_approval_checked_once.sql). */
          if (error instanceof DatabaseRuleError && error.code === 'IL006') throw new OfficerApprovalCheckedError()
          throw error
        }
      },
    },
    parties: mutable('parties'),
    partyLinks: mutable('partyLinks'),
    deals: mutable('deals'),
    dealParties: mutable('dealParties'),
    payments: mutable('payments'),
    links: mutable('links'),
    verifications: mutable('verifications'),
    screenings: {
      ...mutable<ScreeningRow>('screenings'),
      /* A provider's answer older than one already kept for the party and list (screenings_provider_order, ILS01). */
      async insert(orgId, row) {
        try {
          return await insertRow<ScreeningRow>(identity, 'screenings', orgId, row, {}, author('screenings'))
        } catch (error) {
          if (error instanceof DatabaseRuleError && error.code === 'ILS01') throw new StaleProviderScreeningError()
          throw error
        }
      },
    },
    matchDecisions: appendOnly('matchDecisions'),
    sourceOfFunds: mutable('sourceOfFunds'),
    riskAssessments: appendOnly('riskAssessments'),
    enhancedChecks: mutable('enhancedChecks'),

    decisions: {
      ...readable<DecisionRow>('decisions'),
      async append(caller, orgId, row) {
        if (!(await mayDecide(caller, orgId))) throw new DecisionRefusedError()
        if (typeof row.reason !== 'string' || row.reason.trim().length === 0) throw new DecisionRefusedError('A decision needs a written reason')
        if (!DECISION_KINDS.includes(row.decision)) throw new DecisionRefusedError('This is not a decision the record knows')
        const subjects = Object.hasOwn(DECISION_SUBJECTS, row.subjectType) ? DECISION_SUBJECTS[row.subjectType] : undefined
        if (subjects === undefined || (await selectOne(SERVICE, subjects, orgId, row.subjectId)) === null) {
          throw new DecisionRefusedError('A decision needs a deal or party of this organisation as its subject')
        }
        const { officerUserId: _ignored, ...clean } = row as typeof row & { officerUserId?: unknown }
        try {
          /* As the officer: row-level security and the decision guard (IL002) check them again. */
          return await insertRow<DecisionRow>(asCaller(caller), 'decisions', orgId, clean, { officerUserId: caller.userId })
        } catch (error) {
          if (error instanceof DatabaseRuleError && (error.code === '42501' || error.code === 'IL002')) throw new DecisionRefusedError()
          throw error
        }
      },
    },

    reports: {
      async get(caller, orgId, id) {
        if (!(await readsOfficerOnly(caller, orgId))) return null
        return selectOne<ReportRow>(asCaller(caller), 'reports', orgId, id)
      },
      async list(caller, orgId, where) {
        if (!(await readsOfficerOnly(caller, orgId))) return []
        return selectRows<ReportRow>(asCaller(caller), 'reports', orgId, where as AnyRow | undefined)
      },
      async insert(caller, orgId, row) {
        if (!(await seesOfficerOnly(caller, orgId))) throw new ReportAccessError()
        assertNotFiling(row)
        if (row.goamlReference !== null && row.goamlReference !== undefined) {
          throw new ReportFiledError('A goAML reference is recorded with the filing')
        }
        try {
          return await insertRow<ReportRow>(asCaller(caller), 'reports', orgId, { ...row, filedBy: undefined, filedAt: undefined, goamlReference: undefined }, {}, [
            ['created_by', { col: 'created_by', kind: 'uuid' }, caller.userId],
          ])
        } catch (error) {
          if (error instanceof DatabaseRuleError && error.code === '42501') throw new ReportAccessError()
          /* One report per trigger (reports_one_per_trigger). */
          if (error instanceof DatabaseRuleError && error.code === '23505' && /reports_one_per_trigger/.test(error.message)) throw new ReportTriggerTakenError()
          throw error
        }
      },
      async update(caller, orgId, id, patch) {
        if (!(await seesOfficerOnly(caller, orgId))) throw new ReportAccessError()
        assertNotFiling(patch)
        const current = await selectOne<ReportRow>(asCaller(caller), 'reports', orgId, id)
        if (current === null) throw new RowNotFoundError('reports')
        if (current.status === 'filed') throw new ReportFiledError('A filed report cannot be changed')
        if (patch.goamlReference !== undefined && patch.goamlReference !== null) {
          throw new ReportFiledError('A goAML reference is recorded with the filing')
        }
        /* Marked ready only by someone who may decide now, as the local store checks it; the database checks it again (app.reports_ready_by_decider). */
        if (patch.status !== undefined && patch.status !== 'draft' && !(await mayDecide(caller, orgId))) throw new ReportAccessError()
        try {
          return await updateRow<ReportRow>(asCaller(caller), 'reports', orgId, id, patch, REPORT_UPDATABLE)
        } catch (error) {
          /* Marked ready by someone the decider rule refuses: the policy (42501) or, after the lock, the trigger (IL002, app.reports_ready_by_decider). */
          if (error instanceof DatabaseRuleError && (error.code === '42501' || error.code === 'IL002')) throw new ReportAccessError()
          throw error
        }
      },
    },

    reportFilings: {
      async list(caller, orgId, where) {
        if (!(await readsOfficerOnly(caller, orgId))) return []
        return selectRows<ReportFilingRow>(asCaller(caller), 'reportFilings', orgId, where as AnyRow | undefined)
      },
      async append(caller, orgId, row) {
        if (!(await seesOfficerOnly(caller, orgId))) throw new ReportAccessError()
        if (!(await mayDecide(caller, orgId))) throw new ReportFiledError('Only an officer or deputy officer can mark a report as filed')
        const report = await selectOne<ReportRow>(asCaller(caller), 'reports', orgId, row.reportId)
        if (report === null) throw new RowNotFoundError('reports')
        if (typeof row.filedAt !== 'string' || Number.isNaN(Date.parse(row.filedAt))) throw new ReportFiledError('A filing needs the time it was filed')
        if (typeof row.goamlReference !== 'string' || row.goamlReference.trim().length === 0) {
          throw new ReportFiledError('A filing needs the goAML reference')
        }
        /* The goAML day is a date as the local store reads one; the database checks it is not after the recording. */
        if (row.goamlFiledOn !== undefined && row.goamlFiledOn !== null && !isCalendarDate(row.goamlFiledOn)) {
          throw new ReportFiledError('The day it was filed in goAML cannot be after the day the filing is recorded')
        }
        /* The database stamps the time of the filing itself (and the column is not writable by an officer). */
        const { filedBy: _ignored, filedAt: _stamped, ...clean } = row as typeof row & { filedBy?: unknown }
        try {
          return await insertRow<ReportFilingRow>(asCaller(caller), 'reportFilings', orgId, clean, { filedBy: caller.userId })
        } catch (error) {
          if (error instanceof DatabaseRuleError && (error.code === '42501' || error.code === 'IL002')) throw new ReportFiledError('Only an officer or deputy officer can mark a report as filed')
          if (error instanceof DatabaseRuleError && error.code === 'IL003') throw new ReportFiledError(error.message)
          /* report_filings_goaml_filed_on_not_after_recording (20261210301000_goaml_filed_on.sql). */
          if (error instanceof DatabaseRuleError && error.code === '23514' && /report_filings_goaml_filed_on/.test(error.message)) {
            throw new ReportFiledError('The day it was filed in goAML cannot be after the day the filing is recorded')
          }
          throw error
        }
      },
    },

    events: {
      async append(orgId, event) {
        /* The same checks as the local store, with the same messages. The database checks them again and computes the chain. */
        appendEvent(null, { ...event, orgId, at: event.at ?? new Date().toISOString() })
        requireUuid(orgId, 'events.orgId')
        requireUuid(event.subjectId, 'events.subjectId')
        try {
          const [row] = await run(SERVICE, (tx) =>
            tx.query(
              `insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only)
               values ($1::text::uuid, $2::text, $3::text::uuid, $4::text, $5::text, $6::text, $7::text, $8::text::boolean)
               returning ${EVENT_SELECT}`,
              [orgId, event.subjectType, event.subjectId, event.kind, event.actor, event.summary, event.payloadHash, event.officerOnly ? 'true' : 'false'],
            ),
          )
          if (row === undefined) throw new DatabaseRuleError('42501', 'Not permitted')
          return Object.freeze(eventRecord(row))
        } catch (error) {
          const translated = translate(error, 'events')
          /* A return of an upload another check already closed (20261210180100_officer_approval_checked_once.sql). */
          if (translated instanceof DatabaseRuleError && translated.code === 'IL006') throw new OfficerApprovalCheckedError()
          /* A share already withdrawn (events_one_share_withdrawal, 20261211224000_one_share_withdrawal.sql). */
          if (translated instanceof DatabaseRuleError && translated.code === '23505' && /events_one_share_withdrawal/.test(translated.message)) throw new ShareWithdrawnError()
          throw translated
        }
      },
      async list(caller, orgId, where) {
        if (!isUuid(orgId) || !(await mayReadOrg(caller, orgId))) return []
        if (await readsOfficerOnly(caller, orgId)) {
          const rows = await run(asCaller(caller), (tx) => tx.query(`select ${EVENT_SELECT} from public.events where org_id = $1::text::uuid order by seq`, [orgId]))
          return rows.map(eventRecord).filter((event) => matchesWhere(event as unknown as AnyRow, where as AnyRow | undefined))
        }
        /* Everyone else reads the timeline: no officer-only rows, and no seq or hashes, so a gap cannot show. */
        const rows = await run(asCaller(caller), (tx) =>
          tx.query(
            `select org_id::text as "orgId", subject_type as "subjectType", subject_id::text as "subjectId", kind, actor, summary,
               payload_hash as "payloadHash", to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "at"
             from public.event_timeline($1::text::uuid) order by created_at, id`,
            [orgId],
          ),
        )
        return rows
          .map(
            (raw): RedactedEvent => ({
              orgId: String(raw['orgId']),
              subjectType: String(raw['subjectType']),
              subjectId: String(raw['subjectId']),
              kind: String(raw['kind']),
              actor: String(raw['actor']),
              summary: String(raw['summary']),
              payloadHash: String(raw['payloadHash']),
              at: String(raw['at']),
              officerOnly: false,
            }),
          )
          .filter((event) => matchesWhere(event as unknown as AnyRow, where as AnyRow | undefined))
      },
      async verify(orgId): Promise<ChainCheck> {
        if (!isUuid(orgId)) return { ok: true, firstBrokenIndex: null, reason: null }
        const [row] = await run(SERVICE, (tx) => tx.query(`select public.verify_event_chain($1::text::uuid)::text as broken`, [orgId]))
        const broken = row?.['broken']
        if (broken === null || broken === undefined) return { ok: true, firstBrokenIndex: null, reason: null }
        return { ok: false, firstBrokenIndex: Number(broken) - 1, reason: 'The event does not fit the chain recorded before it' }
      },
    },

    /*
     * Issued files and shares: an early refusal by core decidersOf, as
     * decisions.append, before the database answers the same rule under the
     * organisation's lock (app.files_pack_by_decider, app.shares_by_decider,
     * files_insert and shares_insert, 20261211193000_buyer_file_rows_by_decider.sql)
     * and stays the authority. The row names the person: the bound session's
     * own (created_by = auth.uid(), shared_by = auth.uid()), or, written by
     * the service role, the caller.
     */
    files: {
      ...readable<IssuedFileRow>('files'),
      /* One ZIP per inspection pack (files_one_zip_per_pack, 20261210294500_one_zip_per_inspection_pack.sql). */
      async append(caller, orgId, row) {
        const pack = PACK_FILE_KINDS.includes(row.kind)
        if (!(await mayDecide(caller, orgId)) && !(pack && (await ownsBrokerage(caller, orgId)))) throw new IssuedFileRefusedError()
        const person = identity.kind === 'user' ? identity.userId : caller.userId
        try {
          return await insertRow<IssuedFileRow>(identity, 'files', orgId, row, {}, [['created_by', { col: 'created_by', kind: 'uuid' }, person]])
        } catch (error) {
          if (error instanceof DatabaseRuleError && error.code === '23505' && /files_one_zip_per_pack/.test(error.message)) throw new InspectionZipExistsError()
          /* app.files_rendition_subject (IL004): a PDF or ZIP about a file of another kind or of no file of the organisation; the local store repeats it. */
          if (error instanceof DatabaseRuleError && error.code === 'IL004' && (row.kind === 'buyer_file_pdf' || row.kind === 'inspection_pack_zip')) throw new RenditionSubjectError()
          if (error instanceof DatabaseRuleError && (error.code === '42501' || error.code === 'IL002')) throw new IssuedFileRefusedError()
          throw error
        }
      },
    },
    shares: {
      ...readable<ShareRow>('shares'),
      async append(caller, orgId, row) {
        if (!(await mayDecide(caller, orgId))) throw new IssuedFileRefusedError()
        const { sharedBy: _ignored, ...clean } = row as typeof row & { sharedBy?: unknown }
        const person = identity.kind === 'user' ? identity.userId : caller.userId
        try {
          return await insertRow<ShareRow>(identity, 'shares', orgId, clean, { sharedBy: person })
        } catch (error) {
          const refusal = shareRefusalOf(error)
          if (refusal !== null) throw new ShareRefusedError(refusal)
          if (error instanceof DatabaseRuleError && (error.code === '42501' || error.code === 'IL002')) throw new IssuedFileRefusedError()
          throw error
        }
      },
    },
    accessLog: {
      ...readable<AccessLogRow>('accessLog'),
      /* The database stamps `at` (access_log_stamp), and a person holds no insert right on it. */
      async append(orgId, row) {
        const { at: _stamped, ...rest } = row
        try {
          return await insertRow<AccessLogRow>(identity, 'accessLog', orgId, rest, {}, author('accessLog'))
        } catch (error) {
          if (error instanceof DatabaseRuleError && error.code === 'IL002') throw new EmergencyAccessRefusedError(error.message)
          throw error
        }
      },
    },
    emergencyAccess: {
      ...readable<EmergencyAccessRow>('emergencyAccess'),
      /* The database stamps the start, checks who and how long, refuses a second live grant, and writes the granted event (emergency_access_guard, emergency_access_one_live_grant, emergency_access_audit). */
      async append(orgId, row) {
        const { grantedAt: _stamped, ...rest } = row
        try {
          return await insertRow<EmergencyAccessRow>(identity, 'emergencyAccess', orgId, rest)
        } catch (error) {
          /* One live grant per person per organisation (emergency_access_one_live_grant). */
          if (error instanceof DatabaseRuleError && error.code === '23P01') throw new EmergencyAccessHeldError()
          if (error instanceof DatabaseRuleError && (error.code === 'IL002' || error.code === '23514' || error.code === '23502' || error.code === '42501')) {
            throw new EmergencyAccessRefusedError(error.message)
          }
          throw error
        }
      },
    },
    retentionEvents: mutable('retentionEvents'),
    legalHolds: mutable('legalHolds'),
  }
  return store
}
