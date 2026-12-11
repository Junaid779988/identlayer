import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { hashCanonical } from './hash'
import { createLocalStore } from './local-store'
import { buildManifest } from './manifest'
import type { Caller } from './roles'
import {
  APPEND_ONLY_COLLECTIONS,
  DecisionRefusedError,
  ReportAccessError,
  RowNotFoundError,
  type NewStoreRow,
  type ReportRow,
  type Store,
} from './store'

const ORG = 'org-brokerage'
const DEV_ORG = 'org-developer'
const MANAGED_ORG = 'org-managed'

const officer: Caller = { userId: 'user-officer', orgId: ORG, role: 'officer', orgType: 'brokerage' }
const deputy: Caller = { userId: 'user-deputy', orgId: ORG, role: 'deputy_officer', orgType: 'brokerage' }
const owner: Caller = { userId: 'user-owner', orgId: ORG, role: 'owner', orgType: 'brokerage' }
const admin: Caller = { userId: 'user-admin', orgId: ORG, role: 'admin', orgType: 'brokerage' }
const agent: Caller = { userId: 'user-agent', orgId: ORG, role: 'agent', orgType: 'brokerage' }
const viewer: Caller = { userId: 'user-viewer', orgId: ORG, role: 'viewer', orgType: 'brokerage' }
const developerOwner: Caller = { userId: 'user-dev', orgId: DEV_ORG, role: 'owner', orgType: 'developer' }
const developerOfficer: Caller = { userId: 'user-dev-officer', orgId: DEV_ORG, role: 'officer', orgType: 'developer' }
const platformAdmin: Caller = { userId: 'user-platform', orgId: 'org-platform', role: 'owner', orgType: 'platform' }
const managedOfficer: Caller = { userId: 'user-managed', orgId: MANAGED_ORG, role: 'officer', orgType: 'managed_service' }
const blocked = [agent, viewer, admin, developerOwner, developerOfficer, platformAdmin]

const draft: NewStoreRow<ReportRow> = {
  type: 'STR',
  dealId: 'deal-1',
  partyId: 'party-1',
  status: 'draft',
  triggerRuleId: null,
  dueAt: null,
  holdUntil: null,
  goamlReference: null,
  filedBy: null,
  filedAt: null,
  payload: { narrative: 'Demo narrative' },
}

let tick = 0
const clock = () => new Date(Date.parse('2026-12-08T09:00:00.000Z') + tick++ * 1000)

async function seeded(path?: string): Promise<Store> {
  tick = 0
  const store = await createLocalStore({ now: clock, path })
  for (const caller of [officer, deputy, owner, admin, agent, viewer]) {
    await store.memberships.insert(ORG, { userId: caller.userId, role: caller.role, mfaRequired: caller.role !== 'agent' && caller.role !== 'viewer' })
  }
  await store.memberships.insert(MANAGED_ORG, { userId: managedOfficer.userId, role: 'officer', mfaRequired: true })
  await store.memberships.insert(DEV_ORG, { userId: developerOfficer.userId, role: 'officer', mfaRequired: true })
  /* The accepted officer approval names the officer: who decides is core decidersOf (writes pass). */
  await store.officerApprovals.append(ORG, { userId: officer.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-APPROVAL', documentPath: null, approvedAt: '2026-12-01T00:00:00.000Z' })
  /* Decisions need a real subject in the organisation. */
  await store.deals.insert(ORG, {
    id: 'deal-1',
    sector: 'real_estate',
    type: 'sale',
    emirate: null,
    community: null,
    unit: null,
    permitOrTitleReference: null,
    tenure: 'unknown',
    priceAed: null,
    status: 'open',
    agentUserId: null,
  })
  return store
}

const event = (overrides: Record<string, unknown> = {}) => ({
  subjectType: 'party',
  subjectId: 'party-1',
  kind: 'verification.completed',
  actor: 'user-agent',
  summary: 'Identity check passed',
  payloadHash: hashCanonical({ ok: true }),
  officerOnly: false,
  ...overrides,
})

describe('reports: no tipping off', () => {
  it('lets officer, deputy officer and owner insert, read and update', async () => {
    const store = await seeded()
    const report = await store.reports.insert(officer, ORG, draft)
    expect(report.orgId).toBe(ORG)
    expect(await store.reports.get(deputy, ORG, report.id)).toMatchObject({ id: report.id, status: 'draft' })
    expect(await store.reports.list(owner, ORG)).toHaveLength(1)
    const updated = await store.reports.update(deputy, ORG, report.id, { status: 'ready' })
    expect(updated.status).toBe('ready')
    expect(await store.reports.list(officer, ORG, { status: 'draft' })).toHaveLength(0)
  })

  it('returns nothing to an agent, and to every other blocked caller', async () => {
    const store = await seeded()
    const report = await store.reports.insert(officer, ORG, draft)
    for (const caller of blocked) {
      expect(await store.reports.list(caller, ORG)).toEqual([])
      expect(await store.reports.get(caller, ORG, report.id)).toBeNull()
      expect(await store.reportFilings.list(caller, ORG)).toEqual([])
    }
  })

  it('throws when an agent inserts or updates a report, the same way whether or not it exists', async () => {
    const store = await seeded()
    const report = await store.reports.insert(officer, ORG, draft)
    for (const caller of blocked) {
      await expect(store.reports.insert(caller, ORG, draft)).rejects.toBeInstanceOf(ReportAccessError)
      await expect(store.reports.update(caller, ORG, report.id, { status: 'filed' })).rejects.toBeInstanceOf(ReportAccessError)
      const missing = await store.reports.update(caller, ORG, 'no-such-report', { status: 'filed' }).catch((e: unknown) => e)
      const existing = await store.reports.update(caller, ORG, report.id, { status: 'filed' }).catch((e: unknown) => e)
      expect((missing as Error).message).toBe((existing as Error).message)
      await expect(store.reportFilings.append(caller, ORG, { reportId: report.id, goamlReference: null, filedAt: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(ReportAccessError)
    }
    expect(await store.reports.list(officer, ORG)).toHaveLength(1)
    expect((await store.reports.get(officer, ORG, report.id))?.status).toBe('draft')
  })

  it('keeps an officer of one brokerage out of another', async () => {
    const store = await seeded()
    await store.reports.insert(officer, ORG, draft)
    const stranger: Caller = { userId: 'user-x', orgId: 'org-other', role: 'officer', orgType: 'brokerage' }
    expect(await store.reports.list(stranger, ORG)).toEqual([])
    await expect(store.reports.insert(stranger, ORG, draft)).rejects.toBeInstanceOf(ReportAccessError)
  })

  it('lets a managed officer in only for an assigned client', async () => {
    const store = await seeded()
    await store.reports.insert(officer, ORG, draft)
    expect(await store.reports.list(managedOfficer, ORG)).toEqual([])
    await store.managedAssignments.insert(MANAGED_ORG, { clientOrgId: ORG, userId: managedOfficer.userId, namedAsOfficer: true })
    expect(await store.reports.list(managedOfficer, ORG)).toHaveLength(1)
    expect(await store.reports.list({ ...managedOfficer, userId: 'user-colleague' }, ORG)).toEqual([])
    expect(await store.reports.list({ ...managedOfficer, role: 'agent' }, ORG)).toEqual([])
  })

  it('records filings append-only with the caller as filer', async () => {
    const store = await seeded()
    const report = await store.reports.insert(officer, ORG, draft)
    const filing = await store.reportFilings.append(officer, ORG, { reportId: report.id, goamlReference: 'DEMO-REF-1', filedAt: '2026-12-08T10:00:00.000Z' })
    expect(filing.filedBy).toBe(officer.userId)
    expect(await store.reportFilings.list(officer, ORG)).toHaveLength(1)
    await expect(store.reportFilings.append(officer, ORG, { reportId: 'nope', goamlReference: null, filedAt: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(RowNotFoundError)
  })
})

describe('events', () => {
  it('chains events per organisation and verifies', async () => {
    const store = await seeded()
    const a = await store.events.append(ORG, event())
    const b = await store.events.append(ORG, event({ kind: 'screening.completed' }))
    const other = await store.events.append('org-other', event())
    expect([a.seq, b.seq, other.seq]).toEqual([1, 2, 1])
    expect(b.prevHash).toBe(a.hash)
    expect(a.at).toMatch(/^2026-12-08T09:/)
    expect(await store.events.verify(ORG)).toMatchObject({ ok: true })
    expect(await store.events.verify('org-empty')).toMatchObject({ ok: true })
  })

  it('hides report events from agents, viewers, admins and developers, with no gap to see', async () => {
    const store = await seeded()
    await store.events.append(ORG, event())
    await store.events.append(ORG, event({ subjectType: 'report', subjectId: 'report-1', kind: 'report.drafted', summary: 'Report drafted', officerOnly: true }))
    await store.events.append(ORG, event({ kind: 'screening.completed' }))
    for (const caller of [agent, viewer, admin]) {
      const seen = await store.events.list(caller, ORG)
      expect(seen).toHaveLength(2)
      expect(seen.some((e) => e.officerOnly || e.subjectType === 'report')).toBe(false)
      expect(seen.every((e) => !('seq' in e) && !('hash' in e) && !('prevHash' in e))).toBe(true)
    }
    for (const caller of [developerOwner, developerOfficer, platformAdmin]) {
      expect(await store.events.list(caller, ORG)).toEqual([])
    }
    const full = await store.events.list(officer, ORG)
    expect(full).toHaveLength(3)
    expect(full[1]).toMatchObject({ seq: 2, officerOnly: true })
    expect(await store.events.list(agent, ORG, { officerOnly: true })).toEqual([])
    expect(await store.events.list(officer, ORG, { subjectType: 'report' })).toHaveLength(1)
  })

  it('refuses a report event that is not officer-only and a summary with an email address', async () => {
    const store = await seeded()
    await expect(store.events.append(ORG, event({ subjectType: 'report', officerOnly: false }))).rejects.toThrow(/officer-only/)
    await expect(store.events.append(ORG, event({ summary: 'Sent to demo.buyer@example.com' }))).rejects.toThrow(/email/)
    expect(await store.events.list(officer, ORG)).toEqual([])
  })
})

describe('append-only collections', () => {
  it('have no update, remove or delete, at runtime and in the types', async () => {
    const store = await seeded()
    for (const name of APPEND_ONLY_COLLECTIONS) {
      const collection = store[name] as unknown as Record<string, unknown>
      expect(collection['update'], name).toBeUndefined()
      expect(collection['remove'], name).toBeUndefined()
      expect(collection['delete'], name).toBeUndefined()
      expect(collection['insert'], name).toBeUndefined()
      expect(typeof collection['append'], name).toBe('function')
    }
    // @ts-expect-error events cannot be updated
    void store.events.update
    // @ts-expect-error events cannot be removed
    void store.events.remove
    // @ts-expect-error decisions cannot be updated
    void store.decisions.update
    // @ts-expect-error issued files cannot be removed
    void store.files.remove
    // @ts-expect-error the access log cannot be updated
    void store.accessLog.update
    // @ts-expect-error match decisions cannot be updated
    void store.matchDecisions.update
    // @ts-expect-error report filings cannot be updated
    void store.reportFilings.update
    // @ts-expect-error reports cannot be removed
    void store.reports.remove
  })

  it('cannot be changed through a returned row', async () => {
    const store = await seeded()
    const first = await store.events.append(ORG, event())
    expect(() => {
      ;(first as { summary: string }).summary = 'Changed'
    }).toThrow()
    const manifest = buildManifest([{ path: 'summary.json', bytes: new TextEncoder().encode('{}') }])
    const file = await store.files.append(officer, ORG, { kind: 'buyer_file', subjectId: 'deal-1', manifest, rootHash: manifest.rootHash, storagePath: 'files/demo', retainUntil: null })
    file.rootHash = 'tampered'
    file.manifest.entries.length = 0
    const again = await store.files.get(ORG, file.id)
    expect(again?.rootHash).toBe(manifest.rootHash)
    expect(again?.manifest.entries).toHaveLength(1)
    const listed = await store.events.list(officer, ORG)
    ;(listed[0] as { summary: string }).summary = 'Changed'
    expect((await store.events.list(officer, ORG))[0]?.summary).toBe('Identity check passed')
    expect((await store.events.verify(ORG)).ok).toBe(true)
  })

  it('keeps a changed match call as a new row', async () => {
    const store = await seeded()
    const base = { partyId: 'party-1', listEntryReference: 'DEMO-LIST-0005', screeningId: null, reason: 'Demo reason', decidedBy: officer.userId, listEntryHash: null }
    await store.matchDecisions.append(ORG, { ...base, decision: 'false_positive', decidedAt: '2026-12-08T10:00:00.000Z' })
    await store.matchDecisions.append(ORG, { ...base, decision: 'confirmed', decidedAt: '2026-12-09T10:00:00.000Z' })
    expect(await store.matchDecisions.list(ORG, { partyId: 'party-1' })).toHaveLength(2)
  })
})

describe('decisions', () => {
  const proceed = { subjectType: 'deal' as const, subjectId: 'deal-1', decision: 'proceed' as const, reason: 'Checks complete, no concerns' }

  it('accepts an officer and a deputy officer and records who decided', async () => {
    const store = await seeded()
    const a = await store.decisions.append(officer, ORG, proceed)
    const b = await store.decisions.append(deputy, ORG, { ...proceed, decision: 'decline' })
    expect(a.officerUserId).toBe(officer.userId)
    expect(b.officerUserId).toBe(deputy.userId)
    expect(await store.decisions.list(ORG, { subjectId: 'deal-1' })).toHaveLength(2)
  })

  it('refuses a non-officer', async () => {
    const store = await seeded()
    for (const caller of [agent, viewer, admin, owner, developerOwner, developerOfficer, platformAdmin, managedOfficer]) {
      await expect(store.decisions.append(caller, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    }
    expect(await store.decisions.list(ORG)).toEqual([])
  })

  it('refuses a caller who claims the officer role without the membership', async () => {
    const store = await seeded()
    await expect(store.decisions.append({ ...agent, role: 'officer' }, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    await expect(store.decisions.append({ ...officer, userId: 'user-nobody' }, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    await expect(store.decisions.append({ ...officer, orgId: 'org-other' }, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
  })

  it('ignores an officerUserId passed in the row', async () => {
    const store = await seeded()
    const sneaky = { ...proceed, officerUserId: 'user-someone-else' }
    const decision = await store.decisions.append(officer, ORG, sneaky)
    expect(decision.officerUserId).toBe(officer.userId)
  })

  it('accepts a managed officer only when named for the organisation', async () => {
    const store = await seeded()
    await store.organisations.insert({ id: ORG, type: 'brokerage', name: 'Demo Brokerage', slug: 'demo-brokerage-decisions', tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
    await store.organisations.insert({ id: MANAGED_ORG, type: 'managed_service', name: 'Demo Managed Desk', slug: 'demo-managed-desk', tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
    const assignment = await store.managedAssignments.insert(MANAGED_ORG, { clientOrgId: ORG, userId: managedOfficer.userId, namedAsOfficer: false })
    await expect(store.decisions.append(managedOfficer, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    await store.managedAssignments.update(MANAGED_ORG, assignment.id, { namedAsOfficer: true })
    /* Named by the desk, but no accepted approval names them yet (core decidersOf, question 282). */
    await expect(store.decisions.append(managedOfficer, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    await store.officerApprovals.append(ORG, { userId: managedOfficer.userId, kind: 'officer', outsourced: true, moetApprovalReference: 'DEMO-APPROVAL-DESK', documentPath: null, approvedAt: '2026-12-02T00:00:00.000Z' })
    expect((await store.decisions.append(managedOfficer, ORG, proceed)).officerUserId).toBe(managedOfficer.userId)
    await expect(store.decisions.append(managedOfficer, 'org-unassigned', proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
  })

  it('follows core decidersOf: a former officer, and anyone while a newer upload waits, are refused (writes pass)', async () => {
    const store = await seeded()
    await store.memberships.insert(ORG, { userId: 'user-officer-2', role: 'officer', mfaRequired: true })
    const second: Caller = { ...officer, userId: 'user-officer-2' }
    await expect(store.decisions.append(second, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    await store.officerApprovals.append(ORG, { userId: second.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-APPROVAL-2', documentPath: null, approvedAt: null })
    for (const caller of [officer, deputy, second]) await expect(store.decisions.append(caller, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    await store.officerApprovals.append(ORG, { userId: second.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-APPROVAL-2', documentPath: null, approvedAt: '2026-12-03T00:00:00.000Z' })
    await expect(store.decisions.append(officer, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    expect((await store.decisions.append(second, ORG, proceed)).officerUserId).toBe(second.userId)
    expect((await store.decisions.append(deputy, ORG, proceed)).officerUserId).toBe(deputy.userId)
  })

  it('needs a written reason', async () => {
    const store = await seeded()
    await expect(store.decisions.append(officer, ORG, { ...proceed, reason: ' ' })).rejects.toThrow(/reason/)
  })
})

describe('mutable collections', () => {
  it('insert, list by field, update and remove inside one organisation', async () => {
    const store = await seeded()
    const party = await store.parties.insert(ORG, {
      kind: 'individual',
      displayName: 'Demo Buyer One',
      residenceCountry: null,
      nationalityCountry: null,
      sumsubApplicantId: null,
      riskRating: null,
      status: 'invited',
    })
    expect(party.createdAt).toMatch(/^2026-12-08T/)
    expect(await store.parties.get('org-other', party.id)).toBeNull()
    expect(await store.parties.list(ORG, { status: 'invited' })).toHaveLength(1)
    const updated = await store.parties.update(ORG, party.id, { status: 'verified' })
    expect(updated.status).toBe('verified')
    await expect(store.parties.update('org-other', party.id, { status: 'x' })).rejects.toBeInstanceOf(RowNotFoundError)
    const sneaky = { status: 'verified', orgId: 'org-other', id: 'other-id' }
    expect((await store.parties.update(ORG, party.id, sneaky)).orgId).toBe(ORG)
    await store.parties.remove(ORG, party.id)
    expect(await store.parties.list(ORG)).toEqual([])
    await expect(store.parties.insert(ORG, { ...party, id: 'fixed' }).then(() => store.parties.insert(ORG, { ...party, id: 'fixed' }))).rejects.toThrow(/already exists/)
  })

  it('stores organisations', async () => {
    const store = await seeded()
    const org = await store.organisations.insert({
      id: ORG,
      type: 'brokerage',
      name: 'Demo Brokerage',
      slug: 'demo-brokerage',
      tradeLicenceNumber: 'DEMO-TL-1',
      licensingAuthority: null,
      jurisdictionKind: 'mainland',
      goamlOrgReference: null,
      branding: {},
      sectorPackIds: [],
      plan: null,
    })
    expect(org.id).toBe(ORG)
    expect((await store.organisations.update(ORG, { plan: 'demo' })).plan).toBe('demo')
    expect(await store.organisations.list({ type: 'brokerage' })).toHaveLength(1)
    expect(await store.organisations.get('missing')).toBeNull()
  })
})

describe('file persistence', () => {
  it('saves to the given path and loads it again with the rules still in force', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'identlayer-store-'))
    const path = join(dir, 'store.json')
    try {
      const store = await seeded(path)
      const report = await store.reports.insert(officer, ORG, draft)
      await store.events.append(ORG, event())
      await store.events.append(ORG, event({ subjectType: 'report', subjectId: report.id, kind: 'report.drafted', summary: 'Report drafted', officerOnly: true }))
      await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: 'deal-1', decision: 'proceed', reason: 'Checks complete' })

      const reopened = await createLocalStore({ path, now: clock })
      expect(await reopened.reports.list(officer, ORG)).toHaveLength(1)
      expect(await reopened.reports.list(agent, ORG)).toEqual([])
      expect(await reopened.events.list(agent, ORG)).toHaveLength(1)
      expect((await reopened.events.verify(ORG)).ok).toBe(true)
      const next = await reopened.events.append(ORG, event())
      expect(next.seq).toBe(3)
      await expect(reopened.decisions.append(agent, ORG, { subjectType: 'deal', subjectId: 'deal-1', decision: 'proceed', reason: 'x' })).rejects.toBeInstanceOf(DecisionRefusedError)

      const file = JSON.parse(await readFile(path, 'utf8')) as { collections: { events: Array<{ summary: string }> } }
      const first = file.collections.events[0]
      if (!first) throw new Error('expected an event in the file')
      first.summary = 'Edited on disk'
      await writeFile(path, JSON.stringify(file), 'utf8')
      await expect(createLocalStore({ path })).rejects.toThrow(/event chain/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('starts empty when the file does not exist and touches no disk without a path', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'identlayer-store-'))
    try {
      const store = await createLocalStore({ path: join(dir, 'new.json') })
      expect(await store.parties.list(ORG)).toEqual([])
      const memory = await createLocalStore()
      await memory.events.append(ORG, event())
      expect((await memory.events.verify(ORG)).ok).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
