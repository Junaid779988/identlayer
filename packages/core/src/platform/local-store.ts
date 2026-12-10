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
import { callerSeesOfficerOnly, roleMayDecide, type Caller } from './roles'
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
  ReportAccessError,
  ReportFiledError,
  RowNotFoundError,
  type AccessLogRow,
  type AppendOnlyCollection,
  type DecisionRow,
  type ManagedAssignmentRow,
  type MembershipRow,
  type MutableCollection,
  type OrganisationRow,
  type ReportRow,
  type ReportFilingRow,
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
const ALL_COLLECTIONS = ['organisations', 'events', ...ORG_SCOPED] as const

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
    if (path === undefined) return Promise.resolve()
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

  async function addRow<T>(name: string, orgId: string, input: object, forced: Record<string, unknown> = {}): Promise<T> {
    const { id, ...rest } = copy(input) as AnyRow
    const rowId = typeof id === 'string' && id.length > 0 ? id : newId()
    if (rows(name).some((row) => row['id'] === rowId)) throw new Error(`A row with this id already exists in ${name}`)
    const row: AnyRow = { ...rest, ...forced, id: rowId, orgId, createdAt: now().toISOString() }
    rows(name).push(row)
    await save()
    return copy(row) as unknown as T
  }

  async function patchRow<T>(name: string, orgId: string, id: string, patch: object): Promise<T> {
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

  function mutable<T>(name: string): MutableCollection<T> {
    return {
      ...readable<T>(name),
      insert: (orgId, row) => addRow<T>(name, orgId, row),
      update: (orgId, id, patch) => patchRow<T>(name, orgId, id, patch),
      async remove(orgId, id) {
        const list = rows(name)
        const index = list.findIndex((row) => row['id'] === id && row['orgId'] === orgId)
        if (index === -1) throw new RowNotFoundError(name)
        list.splice(index, 1)
        await save()
      },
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

  function mayDecide(claimed: Caller, orgId: string): boolean {
    const caller = confirmed(claimed)
    if (caller === null || !roleMayDecide(caller.role)) return false
    if (caller.orgType === 'developer' || caller.orgType === 'platform') return false
    if (caller.orgId === orgId) return true
    return caller.orgType === 'managed_service' && assignment(caller, orgId)?.namedAsOfficer === true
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
        const { id, ...rest } = copy(input) as AnyRow
        const rowId = typeof id === 'string' && id.length > 0 ? id : newId()
        if (rows('organisations').some((row) => row['id'] === rowId)) throw new Error('An organisation with this id already exists')
        const row: AnyRow = { ...rest, id: rowId, createdAt: now().toISOString() }
        rows('organisations').push(row)
        await save()
        return copy(row) as unknown as OrganisationRow
      },
      async update(id, patch) {
        const row = rows('organisations').find((org) => org['id'] === id)
        if (row === undefined) throw new RowNotFoundError('organisations')
        const { id: _id, createdAt: _createdAt, ...changes } = copy(patch) as AnyRow
        Object.assign(row, changes)
        await save()
        return copy(row) as unknown as OrganisationRow
      },
    },
    memberships: mutable('memberships'),
    managedAssignments: mutable('managedAssignments'),
    officerApprovals: appendOnly('officerApprovals'),
    parties: mutable('parties'),
    partyLinks: mutable('partyLinks'),
    deals: mutable('deals'),
    dealParties: mutable('dealParties'),
    payments: mutable('payments'),
    links: mutable('links'),
    verifications: mutable('verifications'),
    screenings: mutable('screenings'),
    matchDecisions: appendOnly('matchDecisions'),
    sourceOfFunds: mutable('sourceOfFunds'),
    riskAssessments: appendOnly('riskAssessments'),
    enhancedChecks: mutable('enhancedChecks'),

    decisions: {
      ...readable<DecisionRow>('decisions'),
      async append(caller, orgId, row) {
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
        return addRow<DecisionRow>('decisions', orgId, row, { officerUserId: caller.userId })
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
        if (!seesOfficerOnly(caller, orgId)) throw new ReportAccessError()
        assertNotFiling(row)
        return addRow<ReportRow>('reports', orgId, row)
      },
      async update(caller, orgId, id, patch) {
        if (!seesOfficerOnly(caller, orgId)) throw new ReportAccessError()
        assertNotFiling(patch)
        const current = find('reports', orgId, id)
        if (current !== undefined && current['status'] === 'filed') throw new ReportFiledError('A filed report cannot be changed')
        return patchRow<ReportRow>('reports', orgId, id, patch)
      },
    },

    reportFilings: {
      async list(caller, orgId, where) {
        if (!readsOfficerOnly(caller, orgId)) return []
        return listRows<ReportFilingRow>('reportFilings', orgId, where)
      },
      async append(caller, orgId, row) {
        if (!seesOfficerOnly(caller, orgId)) throw new ReportAccessError()
        /* Owners can read reports, but marking one as filed is the officer's act (brief, section 2 rule 1 and section 14). */
        if (!mayDecide(caller, orgId)) throw new ReportFiledError('Only an officer or deputy officer can mark a report as filed')
        const report = find('reports', orgId, row.reportId)
        if (report === undefined) throw new RowNotFoundError('reports')
        if (typeof row.filedAt !== 'string' || Number.isNaN(Date.parse(row.filedAt))) {
          throw new ReportFiledError('A filing needs the time it was filed')
        }
        const filing = await addRow<ReportFilingRow>('reportFilings', orgId, row, { filedBy: caller.userId })
        report['status'] = 'filed'
        report['filedBy'] = filing.filedBy
        report['filedAt'] = filing.filedAt
        report['goamlReference'] = filing.goamlReference ?? report['goamlReference'] ?? null
        await save()
        return filing
      },
    },

    events: {
      async append(orgId, event) {
        const chain = eventsOf(orgId)
        const prev = chain[chain.length - 1] ?? null
        const record = appendEvent(prev, { ...copy(event), orgId, at: event.at ?? now().toISOString() })
        rows('events').push({ ...record })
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

    files: appendOnly('files'),
    shares: appendOnly('shares'),
    accessLog: {
      ...readable<AccessLogRow>('accessLog'),
      async append(orgId, row) {
        /* As the database (app.access_log_emergency_guard): a read under emergency access is logged only by the grant's holder, while it is live. */
        if (typeof row.emergencyAccessId === 'string' && row.emergencyAccessId.length > 0) {
          const grant = find('emergencyAccess', orgId, row.emergencyAccessId) as unknown as EmergencyAccessRow | undefined
          if (grant === undefined || grant.platformUserId !== row.viewerUserId || liveEmergencyGrant([grant], row.viewerUserId, orgId, now()) === null) {
            throw new EmergencyAccessRefusedError('A read is logged under emergency access only by its holder while it lasts')
          }
        } else if (row.fileId === null || row.fileId === undefined || row.subjectType != null || row.subjectId != null) {
          throw new EmergencyAccessRefusedError('An access log row is about a file, or a read under emergency access')
        }
        return addRow<AccessLogRow>('accessLog', orgId, row)
      },
    },
    retentionEvents: mutable('retentionEvents'),
    legalHolds: mutable('legalHolds'),

    /* The database's checks on emergency_access, and its audit trigger, done here for the local mode. */
    emergencyAccess: {
      ...readable<EmergencyAccessRow>('emergencyAccess'),
      async append(orgId, row) {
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
        const grant = await addRow<EmergencyAccessRow>('emergencyAccess', orgId, row, { grantedAt: grantedAt.toISOString() })
        await store.events.append(orgId, {
          subjectType: 'emergency_access',
          subjectId: grant.id,
          kind: EMERGENCY_ACCESS_GRANTED_EVENT,
          actor: grant.platformUserId,
          summary: EMERGENCY_ACCESS_GRANTED_SUMMARY,
          payloadHash: emergencyGrantedPayloadHash(grant),
          officerOnly: true,
          at: grant.grantedAt,
        })
        return grant
      },
    },
  }
  return store
}
