/**
 * The Store contract: one suite, run against every implementation.
 *
 * It is the local store's own suite (packages/core/src/platform/
 * local-store.test.ts) with the fixture a real database needs, so the same
 * assertions hold for the local store and for Postgres:
 *
 *  - Ids are uuids made from readable names (`id('deal-1')`). The local store
 *    takes any string; the database's keys are uuids. Ids that are only probed
 *    for absence ('no-such-report', 'org-empty') stay plain strings, and both
 *    stores must answer "nothing there" for them.
 *  - The organisations, the people (as `auth.users` rows) and a party on the
 *    deal exist before the test, because the database has foreign keys.
 *  - The deal has its agent (the database requires one), and the party is on
 *    the deal, so the agent's timeline covers it (the database shows an agent
 *    only events about their own deals and parties).
 *  - A report is marked ready before it is filed (the database files only a
 *    ready report).
 *
 * Assertions that hold for one implementation only are switched by the
 * harness's capabilities and listed in docs/SUPABASE.md:
 *  - `clock: 'database'`: the time of an event is the database's clock, so
 *    the assertion that it equals the store's injected clock does not run.
 *  - `persistsToFile`: only the local store has a JSON file to reload.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  APPEND_ONLY_COLLECTIONS,
  buildManifest,
  DecisionRefusedError,
  hashCanonical,
  ReportAccessError,
  ReportFiledError,
  RowNotFoundError,
  type Caller,
  type NewStoreRow,
  type ReportRow,
  type Store,
} from '@identlayer/core'

/** A stable uuid for a readable name. */
export function id(name: string): string {
  const hex = createHash('sha256').update(`identlayer-contract:${name}`).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

export interface OpenedStore {
  store: Store
  /** Make these user ids exist as people (`auth.users` in the database). */
  addUsers(userIds: readonly string[]): Promise<void>
  close(): Promise<void>
  /**
   * The store as this person writes it, where the store has one (the Postgres
   * store bound to them). A buyer file names the decider who issued it, for
   * every role (20261211193000_buyer_file_rows_by_decider.sql), so the
   * service role's store cannot write one. Absent: `store` writes it.
   */
  writingAs?(userId: string): Store
}

export interface ContractHarness {
  /** A fresh, empty store. `now` is the clock for implementations that take one. */
  open(now: () => Date): Promise<OpenedStore>
  clock: 'store' | 'database'
}

export const ORG = id('org-brokerage')
export const OTHER_ORG = id('org-other')
export const DEV_ORG = id('org-developer')
export const MANAGED_ORG = id('org-managed')
export const PLATFORM_ORG = id('org-platform')

export const officer: Caller = { userId: id('user-officer'), orgId: ORG, role: 'officer', orgType: 'brokerage' }
export const deputy: Caller = { userId: id('user-deputy'), orgId: ORG, role: 'deputy_officer', orgType: 'brokerage' }
export const owner: Caller = { userId: id('user-owner'), orgId: ORG, role: 'owner', orgType: 'brokerage' }
export const admin: Caller = { userId: id('user-admin'), orgId: ORG, role: 'admin', orgType: 'brokerage' }
export const agent: Caller = { userId: id('user-agent'), orgId: ORG, role: 'agent', orgType: 'brokerage' }
export const viewer: Caller = { userId: id('user-viewer'), orgId: ORG, role: 'viewer', orgType: 'brokerage' }
export const developerOwner: Caller = { userId: id('user-dev'), orgId: DEV_ORG, role: 'owner', orgType: 'developer' }
export const developerOfficer: Caller = { userId: id('user-dev-officer'), orgId: DEV_ORG, role: 'officer', orgType: 'developer' }
export const platformAdmin: Caller = { userId: id('user-platform'), orgId: PLATFORM_ORG, role: 'owner', orgType: 'platform' }
export const managedOfficer: Caller = { userId: id('user-managed'), orgId: MANAGED_ORG, role: 'officer', orgType: 'managed_service' }
const blocked = [agent, viewer, admin, developerOwner, developerOfficer, platformAdmin]

export const DEAL = id('deal-1')
export const PARTY = id('party-1')

const draft: NewStoreRow<ReportRow> = {
  type: 'STR',
  dealId: DEAL,
  partyId: PARTY,
  status: 'draft',
  triggerRuleId: null,
  dueAt: null,
  holdUntil: null,
  goamlReference: null,
  filedBy: null,
  filedAt: null,
  payload: { narrative: 'Demo narrative' },
}

function organisation(orgId: string, type: 'brokerage' | 'developer' | 'managed_service' | 'platform', slug: string) {
  return {
    id: orgId,
    type,
    name: `Demo ${slug}`,
    slug,
    tradeLicenceNumber: null,
    licensingAuthority: null,
    jurisdictionKind: null,
    goamlOrgReference: null,
    branding: {},
    sectorPackIds: [],
    plan: null,
  }
}

/** An officer approval the platform has accepted, naming `userId`: the latest row, so it decides who may decide. */
export function acceptedApproval(userId: string) {
  return { userId, kind: 'officer' as const, outsourced: false, moetApprovalReference: 'DEMO-MOET-CONTRACT', documentPath: null, approvedAt: new Date().toISOString() }
}

/** Every person in the suite, plus some who only appear as strangers. */
const PEOPLE = [officer, deputy, owner, admin, agent, viewer, developerOwner, developerOfficer, platformAdmin, managedOfficer].map((caller) => caller.userId)

export async function seedContractFixture(opened: OpenedStore): Promise<Store> {
  const { store } = opened
  await opened.addUsers([...PEOPLE, id('user-x'), id('user-colleague')])
  await store.organisations.insert(organisation(ORG, 'brokerage', 'demo-brokerage'))
  await store.organisations.insert(organisation(OTHER_ORG, 'brokerage', 'demo-other'))
  await store.organisations.insert(organisation(DEV_ORG, 'developer', 'demo-developer'))
  await store.organisations.insert(organisation(MANAGED_ORG, 'managed_service', 'demo-managed'))
  await store.organisations.insert(organisation(PLATFORM_ORG, 'platform', 'demo-platform'))
  for (const caller of [officer, deputy, owner, admin, agent, viewer]) {
    await store.memberships.insert(ORG, { userId: caller.userId, role: caller.role, mfaRequired: caller.role !== 'agent' && caller.role !== 'viewer' })
  }
  await store.memberships.insert(MANAGED_ORG, { userId: managedOfficer.userId, role: 'officer', mfaRequired: true })
  await store.memberships.insert(DEV_ORG, { userId: developerOfficer.userId, role: 'officer', mfaRequired: true })
  /*
   * The platform's accepted approval of the officer: nobody decides without
   * one (core decidersOf; the database since
   * 20261211110000_deciders_follow_approval.sql). The local store does not read it.
   */
  await store.officerApprovals.append(ORG, acceptedApproval(officer.userId))
  /* Decisions need a real subject in the organisation. */
  await store.deals.insert(ORG, {
    id: DEAL,
    sector: 'ae.real_estate',
    type: 'sale',
    emirate: null,
    community: null,
    unit: null,
    permitOrTitleReference: null,
    tenure: 'unknown',
    priceAed: null,
    status: 'open',
    agentUserId: agent.userId,
  })
  await store.parties.insert(ORG, {
    id: PARTY,
    kind: 'individual',
    displayName: 'Demo Buyer Fixture',
    residenceCountry: null,
    nationalityCountry: null,
    sumsubApplicantId: null,
    riskRating: null,
    status: 'invited',
  })
  await store.dealParties.insert(ORG, { dealId: DEAL, partyId: PARTY, side: 'buyer' })
  return store
}

const event = (overrides: Record<string, unknown> = {}) => ({
  subjectType: 'party',
  subjectId: PARTY,
  kind: 'verification.completed',
  actor: agent.userId,
  summary: 'Identity check passed',
  payloadHash: hashCanonical({ ok: true }),
  officerOnly: false,
  ...overrides,
})

export function describeStoreContract(name: string, harness: ContractHarness): void {
  let tick = 0
  const clock = () => new Date(Date.parse('2026-12-08T09:00:00.000Z') + tick++ * 1000)

  /** Runs `body` against a freshly seeded store and closes it afterwards. */
  function withStore(body: (store: Store, opened: OpenedStore) => Promise<void>) {
    return async () => {
      tick = 0
      const opened = await harness.open(clock)
      try {
        await body(await seedContractFixture(opened), opened)
      } finally {
        await opened.close()
      }
    }
  }

  async function ready(store: Store): Promise<ReportRow> {
    const report = await store.reports.insert(officer, ORG, draft)
    return store.reports.update(officer, ORG, report.id, { status: 'ready' })
  }

  describe(`${name}: reports, no tipping off`, () => {
    it(
      'lets officer, deputy officer and owner insert, read and update',
      withStore(async (store) => {
        const report = await store.reports.insert(officer, ORG, draft)
        expect(report.orgId).toBe(ORG)
        expect(await store.reports.get(deputy, ORG, report.id)).toMatchObject({ id: report.id, status: 'draft' })
        expect(await store.reports.list(owner, ORG)).toHaveLength(1)
        const updated = await store.reports.update(deputy, ORG, report.id, { status: 'ready' })
        expect(updated.status).toBe('ready')
        expect(await store.reports.list(officer, ORG, { status: 'draft' })).toHaveLength(0)
      }),
    )

    it(
      'returns nothing to an agent, and to every other blocked caller',
      withStore(async (store) => {
        const report = await store.reports.insert(officer, ORG, draft)
        for (const caller of blocked) {
          expect(await store.reports.list(caller, ORG)).toEqual([])
          expect(await store.reports.get(caller, ORG, report.id)).toBeNull()
          expect(await store.reportFilings.list(caller, ORG)).toEqual([])
        }
      }),
    )

    it(
      'throws when an agent inserts or updates a report, the same way whether or not it exists',
      withStore(async (store) => {
        const report = await store.reports.insert(officer, ORG, draft)
        for (const caller of blocked) {
          await expect(store.reports.insert(caller, ORG, draft)).rejects.toBeInstanceOf(ReportAccessError)
          await expect(store.reports.update(caller, ORG, report.id, { status: 'filed' })).rejects.toBeInstanceOf(ReportAccessError)
          const missing = await store.reports.update(caller, ORG, 'no-such-report', { status: 'filed' }).catch((e: unknown) => e)
          const existing = await store.reports.update(caller, ORG, report.id, { status: 'filed' }).catch((e: unknown) => e)
          expect((missing as Error).message).toBe((existing as Error).message)
          await expect(
            store.reportFilings.append(caller, ORG, { reportId: report.id, goamlReference: 'DEMO-REF-X', filedAt: '2026-12-08T10:00:00.000Z' }),
          ).rejects.toBeInstanceOf(ReportAccessError)
        }
        expect(await store.reports.list(officer, ORG)).toHaveLength(1)
        expect((await store.reports.get(officer, ORG, report.id))?.status).toBe('draft')
      }),
    )

    it(
      'keeps an officer of one brokerage out of another',
      withStore(async (store) => {
        await store.reports.insert(officer, ORG, draft)
        const stranger: Caller = { userId: id('user-x'), orgId: OTHER_ORG, role: 'officer', orgType: 'brokerage' }
        expect(await store.reports.list(stranger, ORG)).toEqual([])
        await expect(store.reports.insert(stranger, ORG, draft)).rejects.toBeInstanceOf(ReportAccessError)
      }),
    )

    it(
      'lets a managed officer in only for an assigned client',
      withStore(async (store) => {
        await store.reports.insert(officer, ORG, draft)
        expect(await store.reports.list(managedOfficer, ORG)).toEqual([])
        await store.managedAssignments.insert(MANAGED_ORG, { clientOrgId: ORG, userId: managedOfficer.userId, namedAsOfficer: true })
        expect(await store.reports.list(managedOfficer, ORG)).toHaveLength(1)
        expect(await store.reports.list({ ...managedOfficer, userId: id('user-colleague') }, ORG)).toEqual([])
        expect(await store.reports.list({ ...managedOfficer, role: 'agent' }, ORG)).toEqual([])
      }),
    )

    it(
      'lets an assigned managed officer who is not the named officer read, but never file or decide',
      withStore(async (store) => {
        const report = await ready(store)
        await store.managedAssignments.insert(MANAGED_ORG, { clientOrgId: ORG, userId: managedOfficer.userId, namedAsOfficer: false })
        await expect(
          store.reportFilings.append(managedOfficer, ORG, { reportId: report.id, goamlReference: 'DEMO-REF-M', filedAt: '2026-12-08T10:00:00.000Z' }),
        ).rejects.toBeInstanceOf(ReportFiledError)
        await expect(
          store.decisions.append(managedOfficer, ORG, { subjectType: 'deal', subjectId: DEAL, decision: 'proceed', reason: 'Demo reason' }),
        ).rejects.toBeInstanceOf(DecisionRefusedError)
        expect(await store.reportFilings.list(officer, ORG)).toEqual([])
        expect((await store.reports.get(officer, ORG, report.id))?.status).toBe('ready')
      }),
    )

    it(
      'trusts the membership, not the organisation type or role a caller claims',
      withStore(async (store) => {
        const report = await store.reports.insert(officer, ORG, draft)
        await store.events.append(ORG, event({ subjectType: 'report', subjectId: report.id, kind: 'report.drafted', summary: 'Report drafted', officerOnly: true, actor: officer.userId }))
        expect((await store.events.list(officer, ORG)).some((e) => e.subjectType === 'report')).toBe(true)
        const forged: Caller[] = [
          { ...agent, orgType: 'managed_service' },
          { ...agent, role: 'deputy_officer' },
          { ...viewer, role: 'owner' },
          { ...developerOfficer, orgType: 'brokerage' },
          { ...platformAdmin, orgId: ORG, orgType: 'brokerage' },
          { ...managedOfficer, orgType: 'brokerage', orgId: ORG },
        ]
        for (const caller of forged) {
          expect(await store.reports.list(caller, ORG)).toEqual([])
          expect(await store.reports.get(caller, ORG, report.id)).toBeNull()
          await expect(store.reports.update(caller, ORG, report.id, { payload: {} })).rejects.toBeInstanceOf(ReportAccessError)
          const events = await store.events.list(caller, ORG)
          expect(events.some((e) => e.officerOnly || e.subjectType === 'report')).toBe(false)
        }
      }),
    )

    it(
      'records filings append-only with the caller as filer',
      withStore(async (store) => {
        const report = await ready(store)
        const filing = await store.reportFilings.append(officer, ORG, { reportId: report.id, goamlReference: 'DEMO-REF-1', filedAt: '2026-12-08T10:00:00.000Z' })
        expect(filing.filedBy).toBe(officer.userId)
        expect(await store.reportFilings.list(officer, ORG)).toHaveLength(1)
        const filed = await store.reports.get(officer, ORG, report.id)
        expect(filed).toMatchObject({ status: 'filed', filedBy: officer.userId, goamlReference: 'DEMO-REF-1' })
        await expect(store.reports.update(officer, ORG, report.id, { payload: {} })).rejects.toBeInstanceOf(ReportFiledError)
        await expect(store.reportFilings.append(officer, ORG, { reportId: 'nope', goamlReference: 'DEMO-REF-2', filedAt: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(RowNotFoundError)
      }),
    )

    /*
     * One rule for filed_at in both modes (parity pass, 10 December 2026):
     * the moment the filing was recorded, stamped by the store's own clock
     * (the database's clock_timestamp(), app.stamp_filed_at; the local
     * store's clock), whatever time is sent. The day the officer says they
     * filed in goAML is kept in the filing event's payload (filedOn); see
     * open question 194.
     */
    it(
      'stamps filed_at with the store clock, whatever time is sent, on the filing and the report',
      withStore(async (store) => {
        const report = await ready(store)
        const sent = '2001-01-01T00:00:00.000Z'
        const filing = await store.reportFilings.append(officer, ORG, { reportId: report.id, goamlReference: 'DEMO-REF-T', filedAt: sent })
        expect(filing.filedAt).not.toBe(sent)
        expect(Math.abs(Date.parse(filing.filedAt) - Date.parse(filing.createdAt))).toBeLessThan(60_000)
        const filed = await store.reports.get(officer, ORG, report.id)
        expect(filed?.filedAt !== null && filed?.filedAt !== undefined && Date.parse(filed.filedAt)).toBe(Date.parse(filing.filedAt))
        const [listed] = await store.reportFilings.list(officer, ORG, { reportId: report.id })
        expect(listed && Date.parse(listed.filedAt)).toBe(Date.parse(filing.filedAt))
      }),
    )

    /*
     * filed_at is the recording; the day the officer filed in goAML is a fact
     * of its own, kept on the filing row (goaml_filed_on,
     * 20261210301000_goaml_filed_on.sql). Events keep only a hash of their
     * payload (core events.ts), so a day kept only there is lost (parity
     * review, 10 December 2026).
     */
    it(
      'keeps the goAML day the officer gives on the filing, and refuses one after the day it is recorded',
      withStore(async (store) => {
        const report = await ready(store)
        await expect(
          store.reportFilings.append(officer, ORG, { reportId: report.id, goamlReference: 'DEMO-REF-F', filedAt: '2026-12-08T10:00:00.000Z', goamlFiledOn: '2999-01-01' }),
        ).rejects.toBeInstanceOf(ReportFiledError)
        expect((await store.reports.get(officer, ORG, report.id))?.status).toBe('ready')
        await expect(
          store.reportFilings.append(officer, ORG, { reportId: report.id, goamlReference: 'DEMO-REF-F', filedAt: '2026-12-08T10:00:00.000Z', goamlFiledOn: '8 December' }),
        ).rejects.toBeInstanceOf(ReportFiledError)
        const filing = await store.reportFilings.append(officer, ORG, { reportId: report.id, goamlReference: 'DEMO-REF-F', filedAt: '2026-12-08T10:00:00.000Z', goamlFiledOn: '2020-01-15' })
        expect(filing.goamlFiledOn).toBe('2020-01-15')
        const [listed] = await store.reportFilings.list(officer, ORG, { reportId: report.id })
        expect(listed?.goamlFiledOn).toBe('2020-01-15')
      }),
    )

    it(
      'refuses to mark a report filed by editing it, and refuses a filing by the owner',
      withStore(async (store) => {
        await expect(store.reports.insert(officer, ORG, { ...draft, status: 'filed' })).rejects.toBeInstanceOf(ReportFiledError)
        const report = await ready(store)
        await expect(store.reports.update(officer, ORG, report.id, { status: 'filed' })).rejects.toBeInstanceOf(ReportFiledError)
        await expect(store.reportFilings.append(owner, ORG, { reportId: report.id, goamlReference: 'DEMO-REF-3', filedAt: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(ReportFiledError)
        expect((await store.reports.get(officer, ORG, report.id))?.status).toBe('ready')
      }),
    )
  })

  describe(`${name}: events`, () => {
    it(
      'chains events per organisation and verifies',
      withStore(async (store) => {
        const a = await store.events.append(ORG, event())
        const b = await store.events.append(ORG, event({ kind: 'screening.completed' }))
        const other = await store.events.append(OTHER_ORG, event())
        /* The database also records membership changes as events, so the chain of ORG may not start with `a`. */
        expect(b.seq).toBe(a.seq + 1)
        expect(other.seq).toBe(1)
        expect(b.prevHash).toBe(a.hash)
        if (harness.clock === 'store') expect(a.at).toMatch(/^2026-12-08T09:/)
        else expect(Date.parse(a.at)).not.toBeNaN()
        expect(await store.events.verify(ORG)).toMatchObject({ ok: true })
        expect(await store.events.verify('org-empty')).toMatchObject({ ok: true })
      }),
    )

    it(
      'hides report events from agents, viewers, admins and developers, with no gap to see',
      withStore(async (store) => {
        const before = new Map<Caller, number>()
        for (const caller of [agent, viewer, admin, officer]) before.set(caller, (await store.events.list(caller, ORG)).length)
        await store.events.append(ORG, event())
        await store.events.append(ORG, event({ subjectType: 'report', subjectId: id('report-1'), kind: 'report.drafted', summary: 'Report drafted', officerOnly: true, actor: officer.userId }))
        await store.events.append(ORG, event({ kind: 'screening.completed' }))
        for (const caller of [agent, viewer, admin]) {
          const seen = await store.events.list(caller, ORG)
          expect(seen).toHaveLength((before.get(caller) ?? 0) + 2)
          expect(seen.some((e) => e.officerOnly || e.subjectType === 'report')).toBe(false)
          expect(seen.every((e) => !('seq' in e) && !('hash' in e) && !('prevHash' in e))).toBe(true)
        }
        for (const caller of [developerOwner, developerOfficer, platformAdmin]) {
          expect(await store.events.list(caller, ORG)).toEqual([])
        }
        const full = await store.events.list(officer, ORG)
        const base = before.get(officer) ?? 0
        expect(full).toHaveLength(base + 3)
        expect(full[base + 1]).toMatchObject({ seq: ((full[base] as { seq?: number } | undefined)?.seq ?? 0) + 1, officerOnly: true })
        expect(await store.events.list(agent, ORG, { officerOnly: true })).toEqual([])
        expect(await store.events.list(officer, ORG, { subjectType: 'report' })).toHaveLength(1)
      }),
    )

    it(
      'refuses a report event that is not officer-only and a summary with an email address',
      withStore(async (store) => {
        const before = await store.events.list(officer, ORG)
        await expect(store.events.append(ORG, event({ subjectType: 'report', officerOnly: false }))).rejects.toThrow(/officer-only/)
        await expect(store.events.append(ORG, event({ summary: 'Sent to demo.buyer@example.com' }))).rejects.toThrow(/email/)
        expect(await store.events.list(officer, ORG)).toEqual(before)
      }),
    )
  })

  describe(`${name}: append-only collections`, () => {
    it(
      'have no update, remove or delete, at runtime and in the types',
      withStore(async (store) => {
        for (const collectionName of APPEND_ONLY_COLLECTIONS) {
          const collection = store[collectionName] as unknown as Record<string, unknown>
          expect(collection['update'], collectionName).toBeUndefined()
          expect(collection['remove'], collectionName).toBeUndefined()
          expect(collection['delete'], collectionName).toBeUndefined()
          expect(collection['insert'], collectionName).toBeUndefined()
          expect(typeof collection['append'], collectionName).toBe('function')
        }
        // @ts-expect-error events cannot be updated
        void store.events.update
        // @ts-expect-error decisions cannot be updated
        void store.decisions.update
        // @ts-expect-error issued files cannot be removed
        void store.files.remove
        // @ts-expect-error the access log cannot be updated
        void store.accessLog.update
        // @ts-expect-error report filings cannot be updated
        void store.reportFilings.update
        // @ts-expect-error reports cannot be removed
        void store.reports.remove
      }),
    )

    it(
      'cannot be changed through a returned row',
      withStore(async (store, opened) => {
        const first = await store.events.append(ORG, event())
        expect(() => {
          ;(first as { summary: string }).summary = 'Changed'
        }).toThrow()
        const manifest = buildManifest([{ path: 'summary.json', bytes: new TextEncoder().encode('{}') }])
        const issuer = opened.writingAs?.(officer.userId) ?? store
        const file = await issuer.files.append(officer, ORG, { kind: 'buyer_file', subjectId: DEAL, manifest, rootHash: manifest.rootHash, storagePath: 'files/demo', retainUntil: null })
        file.rootHash = 'tampered'
        file.manifest.entries.length = 0
        const again = await store.files.get(ORG, file.id)
        expect(again?.rootHash).toBe(manifest.rootHash)
        expect(again?.manifest.entries).toHaveLength(1)
        const ours = (events: Awaited<ReturnType<Store['events']['list']>>) => events.find((e) => 'hash' in e && e.hash === first.hash)
        const listed = ours(await store.events.list(officer, ORG))
        expect(listed).toBeDefined()
        ;(listed as { summary: string }).summary = 'Changed'
        expect(ours(await store.events.list(officer, ORG))?.summary).toBe('Identity check passed')
        expect((await store.events.verify(ORG)).ok).toBe(true)
      }),
    )

    it(
      'keeps a changed match call as a new row',
      withStore(async (store) => {
        const base = { partyId: PARTY, listEntryReference: 'DEMO-LIST-0005', screeningId: null, reason: 'Demo reason', decidedBy: officer.userId, listEntryHash: null }
        await store.matchDecisions.append(ORG, { ...base, decision: 'false_positive', decidedAt: '2026-12-08T10:00:00.000Z' })
        await store.matchDecisions.append(ORG, { ...base, decision: 'confirmed', decidedAt: '2026-12-09T10:00:00.000Z' })
        expect(await store.matchDecisions.list(ORG, { partyId: PARTY })).toHaveLength(2)
      }),
    )
  })

  describe(`${name}: decisions`, () => {
    const proceed = { subjectType: 'deal' as const, subjectId: DEAL, decision: 'proceed' as const, reason: 'Checks complete, no concerns' }

    it(
      'accepts an officer and a deputy officer and records who decided',
      withStore(async (store) => {
        const a = await store.decisions.append(officer, ORG, proceed)
        const b = await store.decisions.append(deputy, ORG, { ...proceed, decision: 'decline' })
        expect(a.officerUserId).toBe(officer.userId)
        expect(b.officerUserId).toBe(deputy.userId)
        expect(await store.decisions.list(ORG, { subjectId: DEAL })).toHaveLength(2)
      }),
    )

    it(
      'accepts a hold',
      withStore(async (store) => {
        const hold = await store.decisions.append(officer, ORG, { ...proceed, decision: 'hold', reason: 'Waiting for the bank letter' })
        expect(hold.decision).toBe('hold')
        expect((await store.deals.update(ORG, DEAL, { status: 'on_hold' })).status).toBe('on_hold')
      }),
    )

    it(
      'refuses a non-officer',
      withStore(async (store) => {
        for (const caller of [agent, viewer, admin, owner, developerOwner, developerOfficer, platformAdmin, managedOfficer]) {
          await expect(store.decisions.append(caller, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
        }
        expect(await store.decisions.list(ORG)).toEqual([])
      }),
    )

    it(
      'refuses a caller who claims the officer role without the membership',
      withStore(async (store) => {
        await expect(store.decisions.append({ ...agent, role: 'officer' }, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
        await expect(store.decisions.append({ ...officer, userId: 'user-nobody' }, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
        await expect(store.decisions.append({ ...officer, orgId: OTHER_ORG }, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
      }),
    )

    it(
      'ignores an officerUserId passed in the row',
      withStore(async (store) => {
        const sneaky = { ...proceed, officerUserId: deputy.userId }
        const decision = await store.decisions.append(officer, ORG, sneaky)
        expect(decision.officerUserId).toBe(officer.userId)
      }),
    )

    it(
      'accepts a managed officer only when named for the organisation',
      withStore(async (store) => {
        const assignment = await store.managedAssignments.insert(MANAGED_ORG, { clientOrgId: ORG, userId: managedOfficer.userId, namedAsOfficer: false })
        await expect(store.decisions.append(managedOfficer, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
        await store.managedAssignments.update(MANAGED_ORG, assignment.id, { namedAsOfficer: true })
        /* Named by the desk, and named by the accepted approval (core decidersOf). */
        await store.officerApprovals.append(ORG, acceptedApproval(managedOfficer.userId))
        expect((await store.decisions.append(managedOfficer, ORG, proceed)).officerUserId).toBe(managedOfficer.userId)
        await expect(store.decisions.append(managedOfficer, OTHER_ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
      }),
    )

    it(
      'needs a written reason and a subject of the organisation',
      withStore(async (store) => {
        await expect(store.decisions.append(officer, ORG, { ...proceed, reason: ' ' })).rejects.toThrow(/reason/)
        await expect(store.decisions.append(officer, ORG, { ...proceed, subjectId: id('deal-elsewhere') })).rejects.toBeInstanceOf(DecisionRefusedError)
      }),
    )
  })

  describe(`${name}: mutable collections`, () => {
    it(
      'insert, list by field, update and remove inside one organisation',
      withStore(async (store) => {
        const party = await store.parties.insert(ORG, {
          kind: 'individual',
          displayName: 'Demo Buyer One',
          residenceCountry: null,
          nationalityCountry: null,
          sumsubApplicantId: null,
          riskRating: null,
          status: 'invited',
        })
        expect(Date.parse(party.createdAt)).not.toBeNaN()
        expect(await store.parties.get(OTHER_ORG, party.id)).toBeNull()
        expect(await store.parties.get('org-other', party.id)).toBeNull()
        expect(await store.parties.list(ORG, { status: 'invited', displayName: 'Demo Buyer One' })).toHaveLength(1)
        const updated = await store.parties.update(ORG, party.id, { status: 'with_compliance' })
        expect(updated.status).toBe('with_compliance')
        await expect(store.parties.update(OTHER_ORG, party.id, { status: 'x' })).rejects.toBeInstanceOf(RowNotFoundError)
        const sneaky = { status: 'submitted', orgId: OTHER_ORG, id: id('other-id') }
        const kept = await store.parties.update(ORG, party.id, sneaky)
        expect(kept.orgId).toBe(ORG)
        expect(kept.id).toBe(party.id)
        await store.parties.remove(ORG, party.id)
        expect(await store.parties.list(ORG, { displayName: 'Demo Buyer One' })).toEqual([])
        await expect(store.parties.remove(ORG, party.id)).rejects.toBeInstanceOf(RowNotFoundError)
        const fixed = { ...party, id: id('fixed') }
        await store.parties.insert(ORG, fixed)
        await expect(store.parties.insert(ORG, fixed)).rejects.toThrow(/already exists/)
      }),
    )

    it(
      'round-trips every kind of value',
      withStore(async (store) => {
        const payment = await store.payments.insert(ORG, {
          dealId: DEAL,
          payerPartyId: PARTY,
          method: 'bank_transfer',
          amountAed: 1250000.5,
          paidOn: '2026-12-07',
          thirdPartyPayer: false,
          virtualAssetConversion: 'none',
          anonymityEnhanced: false,
        })
        expect(await store.payments.get(ORG, payment.id)).toMatchObject({ amountAed: 1250000.5, paidOn: '2026-12-07', thirdPartyPayer: false, payerPartyId: PARTY })
        const funds = await store.sourceOfFunds.insert(ORG, {
          partyId: PARTY,
          dealId: DEAL,
          kind: 'funds',
          sourceType: 'salary',
          amountAed: 400000,
          description: 'Demo savings',
          documentPaths: [`uploads/${ORG}/${PARTY}/b.pdf`, `uploads/${ORG}/${PARTY}/a.pdf`],
          verifiedBy: null,
          verifiedAt: null,
        })
        expect(funds.documentPaths).toEqual([`uploads/${ORG}/${PARTY}/b.pdf`, `uploads/${ORG}/${PARTY}/a.pdf`])
        expect(funds.amountAed).toBe(400000)
        const screening = await store.screenings.insert(ORG, {
          partyId: PARTY,
          listId: 'demo-list',
          listVersionHash: hashCanonical({ list: 'demo' }),
          result: 'possible_match',
          matches: [{ listEntryRef: 'DEMO-LIST-0005', score: 0.91 }] as never,
        })
        expect((await store.screenings.list(ORG, { partyId: PARTY }))[0]?.matches).toEqual([{ listEntryRef: 'DEMO-LIST-0005', score: 0.91 }])
        expect(await store.screenings.list(ORG, { result: 'possible_match', id: screening.id })).toHaveLength(1)
        const link = await store.links.insert(ORG, { partyId: PARTY, dealId: DEAL, purpose: 'onboarding', tokenHash: hashCanonical({ token: 1 }), expiresAt: '2026-12-15T09:00:00.000Z', usedAt: null })
        expect(link.expiresAt).toBe('2026-12-15T09:00:00.000Z')
        expect((await store.links.update(ORG, link.id, { usedAt: '2026-12-09T08:30:00.000Z' })).usedAt).toBe('2026-12-09T08:30:00.000Z')
        expect(await store.links.list(ORG, { usedAt: null })).toEqual([])
      }),
    )

    it(
      'stores organisations',
      withStore(async (store) => {
        const stored = id('org-stored')
        const org = await store.organisations.insert({
          id: stored,
          type: 'brokerage',
          name: 'Demo Brokerage Stored',
          slug: 'demo-brokerage-stored',
          tradeLicenceNumber: 'DEMO-TL-1',
          licensingAuthority: null,
          jurisdictionKind: 'mainland',
          goamlOrgReference: null,
          branding: { accentColour: null },
          sectorPackIds: ['ae.real_estate'],
          plan: null,
        })
        expect(org.id).toBe(stored)
        expect(org.sectorPackIds).toEqual(['ae.real_estate'])
        expect((await store.organisations.update(stored, { plan: 'demo' })).plan).toBe('demo')
        expect(await store.organisations.list({ slug: 'demo-brokerage-stored', type: 'brokerage' })).toHaveLength(1)
        expect(await store.organisations.get('missing')).toBeNull()
      }),
    )
  })
}
