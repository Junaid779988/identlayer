/**
 * Every officer write follows the decider rule in the local store and the
 * caller-scoped store (writes pass, 11 December 2026), as the database does
 * (supabase/migrations/20261211121500_every_decider_write.sql): decisions,
 * match decisions, filings, legal holds, a report marked ready, events that
 * record a decision and the inspection pack's files and events. Who decides
 * is core decidersOf (./deciders.ts). Also: one report draft per trigger key.
 */
import { describe, expect, it } from 'vitest'
import { DECIDER_EVENT_KINDS, eventKindDecides, eventKindExportsPack } from './deciders'
import { hashCanonical } from './hash'
import { createLocalStore } from './local-store'
import type { Caller } from './roles'
import { OrgAccessError, scopeStoreToCaller } from './scoped-store'
import { ReportAccessError, ReportTriggerTakenError, type ReportRow, type Store } from './store'

const ORG = 'org-writes'
const DESK = 'org-writes-desk'
const who = (userId: string, role: Caller['role'], orgId = ORG, orgType: Caller['orgType'] = 'brokerage'): Caller => ({ userId, orgId, role, orgType })
const officer = who('writes-officer', 'officer')
const other = who('writes-other', 'officer')
const deputy = who('writes-deputy', 'deputy_officer')
const owner = who('writes-owner', 'owner')
const agent = who('writes-agent', 'agent')
const desk = who('writes-desk', 'officer', DESK, 'managed_service')

const org = (id: string, type: 'brokerage' | 'managed_service') => ({ id, type, name: `Demo ${id}`, slug: id, tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
const draft: Omit<ReportRow, 'id' | 'orgId' | 'createdAt'> = { type: 'STR', dealId: null, partyId: 'party-writes', status: 'draft', triggerRuleId: null, dueAt: null, holdUntil: null, goamlReference: null, filedBy: null, filedAt: null, payload: {} }

let tick = 0
async function world(): Promise<Store> {
  tick = 0
  const store = await createLocalStore({ now: () => new Date(Date.parse('2026-12-11T08:00:00.000Z') + tick++ * 1000) })
  await store.organisations.insert(org(ORG, 'brokerage'))
  await store.organisations.insert(org(DESK, 'managed_service'))
  for (const caller of [officer, other, deputy, owner, agent, desk]) await store.memberships.insert(caller.orgId, { userId: caller.userId, role: caller.role, mfaRequired: true })
  await store.managedAssignments.insert(DESK, { clientOrgId: ORG, userId: desk.userId, namedAsOfficer: true })
  await store.parties.insert(ORG, { id: 'party-writes', kind: 'individual', displayName: 'Demo Writes Buyer', residenceCountry: null, nationalityCountry: null, sumsubApplicantId: null, riskRating: null, status: 'submitted' })
  return store
}

const approve = (store: Store, userId: string, outsourced = false) =>
  store.officerApprovals.append(ORG, { userId, kind: 'officer', outsourced, moetApprovalReference: 'DEMO-APPROVAL', documentPath: null, approvedAt: '2026-12-01T00:00:00.000Z' })
const upload = (store: Store, userId: string) =>
  store.officerApprovals.append(ORG, { userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-UPLOAD', documentPath: null, approvedAt: null })

const event = (kind: string, actor: string) => ({ subjectType: 'party', subjectId: 'party-writes', kind, actor, summary: 'Demo event', payloadHash: hashCanonical({ kind }), officerOnly: true })
const pack = (createdBy: string) => ({ kind: 'inspection_pack', subjectId: ORG, manifest: { version: 1 } as never, rootHash: hashCanonical({ createdBy, tick: tick++ }), storagePath: `files/${ORG}/${tick}.zip`, retainUntil: null, createdBy })

/** Each guarded write by `caller` through their scoped store: 'ok' or 'refused', in the order hold, ready, decision event, match call, export event, pack file. */
async function writes(store: Store, caller: Caller): Promise<string[]> {
  const scoped = scopeStoreToCaller(store, caller)
  const report = await store.reports.insert(officer, ORG, draft).catch(async () => (await store.reports.list(deputy, ORG))[0]!)
  const attempts: Array<() => Promise<unknown>> = [
    () => scoped.legalHolds.insert(ORG, { subjectType: 'party', subjectId: 'party-writes', reason: 'Demo hold', placedBy: caller.userId, releasedAt: null }),
    () => scoped.reports.update(caller, ORG, report.id, { status: 'ready' }),
    () => scoped.events.append(ORG, event('decision.recorded', caller.userId)),
    () => scoped.matchDecisions.append(ORG, { partyId: 'party-writes', listEntryReference: 'DEMO-L-1', screeningId: null, decision: 'false_positive', reason: 'Demo reason', decidedBy: caller.userId, decidedAt: '2026-12-11T08:00:00.000Z', listEntryHash: null }),
    () => scoped.events.append(ORG, event('inspection.exported', caller.userId)),
    () => scoped.files.append(ORG, pack(caller.userId) as never),
  ]
  const out: string[] = []
  for (const attempt of attempts) {
    try {
      await attempt()
      out.push('ok')
    } catch (error) {
      if (!(error instanceof OrgAccessError || error instanceof ReportAccessError)) throw error
      out.push('refused')
    }
  }
  return out
}

const ALL_OK = ['ok', 'ok', 'ok', 'ok', 'ok', 'ok']
const NONE = ['refused', 'refused', 'refused', 'refused', 'refused', 'refused']
const OWNER_ONLY_PACK = ['refused', 'refused', 'refused', 'refused', 'ok', 'ok']

describe('every officer write follows the decider rule (writes pass)', () => {
  it('refuses everyone but the owner on the pack before an accepted approval', async () => {
    const store = await world()
    expect(await writes(store, officer)).toEqual(NONE)
    expect(await writes(store, deputy)).toEqual(NONE)
    expect(await writes(store, owner)).toEqual(OWNER_ONLY_PACK)
  })

  it('lets the approved officer and the deputy write each, and no other officer, owner, agent or desk officer', async () => {
    const store = await world()
    await approve(store, officer.userId)
    expect(await writes(store, officer)).toEqual(ALL_OK)
    expect(await writes(store, deputy)).toEqual(ALL_OK)
    expect(await writes(store, other)).toEqual(NONE)
    expect(await writes(store, owner)).toEqual(OWNER_ONLY_PACK)
    expect(await writes(store, agent)).toEqual(NONE)
    expect(await writes(store, desk)).toEqual(NONE)
  })

  it('refuses the officer an approval no longer names, and everyone while a newer upload waits', async () => {
    const store = await world()
    await approve(store, officer.userId)
    await upload(store, other.userId)
    expect(await writes(store, officer)).toEqual(NONE)
    expect(await writes(store, deputy)).toEqual(NONE)
    expect(await writes(store, owner)).toEqual(OWNER_ONLY_PACK)
    await approve(store, other.userId)
    expect(await writes(store, officer)).toEqual(NONE)
    expect(await writes(store, other)).toEqual(ALL_OK)
  })

  it('lets the desk officer write once an accepted approval names them, while the desk names them', async () => {
    const store = await world()
    await approve(store, desk.userId, true)
    expect(await writes(store, desk)).toEqual(ALL_OK)
    expect(await writes(store, officer)).toEqual(NONE)
    const [assignment] = await store.managedAssignments.list(DESK, { clientOrgId: ORG })
    await store.managedAssignments.update(DESK, assignment!.id, { namedAsOfficer: false })
    expect(await writes(store, desk)).toEqual(NONE)
  })

  it('releases a legal hold only as someone who may decide', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const hold = await scopeStoreToCaller(store, officer).legalHolds.insert(ORG, { subjectType: 'party', subjectId: 'party-writes', reason: 'Demo hold', placedBy: officer.userId, releasedAt: null })
    const release = { releasedAt: '2026-12-11T09:00:00.000Z', releasedBy: other.userId, releaseReason: 'Demo release' }
    await expect(scopeStoreToCaller(store, other).legalHolds.update(ORG, hold.id, release)).rejects.toBeInstanceOf(OrgAccessError)
    await expect(scopeStoreToCaller(store, owner).legalHolds.update(ORG, hold.id, release)).rejects.toBeInstanceOf(OrgAccessError)
    expect((await scopeStoreToCaller(store, deputy).legalHolds.update(ORG, hold.id, { ...release, releasedBy: deputy.userId })).releasedBy).toBe(deputy.userId)
  })

  it('records a filing only for someone who may decide, in the local store itself', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const report = await store.reports.insert(officer, ORG, draft)
    await store.reports.update(officer, ORG, report.id, { status: 'ready' })
    await expect(store.reportFilings.append(other, ORG, { reportId: report.id, goamlReference: 'DEMO-GOAML-1', filedBy: other.userId, filedAt: '2026-12-11T09:00:00.000Z' } as never)).rejects.toThrow(/officer or deputy officer/)
    expect((await store.reportFilings.append(deputy, ORG, { reportId: report.id, goamlReference: 'DEMO-GOAML-1', filedBy: deputy.userId, filedAt: '2026-12-11T09:00:00.000Z' } as never)).filedBy).toBe(deputy.userId)
  })

  it('leaves other events and files to every writer as before', async () => {
    const store = await world()
    await scopeStoreToCaller(store, agent).events.append(ORG, { ...event('party.submitted', agent.userId), officerOnly: false })
    await scopeStoreToCaller(store, other).events.append(ORG, event('note.added', other.userId))
    await scopeStoreToCaller(store, other).files.append(ORG, { ...pack(other.userId), kind: 'buyer_file', subjectId: 'party-writes' } as never)
  })
})

describe('the decider event kinds', () => {
  it('names every decision.* kind, the listed kinds, and the pack kinds apart', () => {
    expect(eventKindDecides('decision.recorded')).toBe(true)
    expect(eventKindDecides('decision.hold_recorded')).toBe(true)
    for (const kind of DECIDER_EVENT_KINDS) expect(eventKindDecides(kind)).toBe(true)
    expect(eventKindDecides('note.added')).toBe(false)
    expect(eventKindDecides('report.draft_created')).toBe(false)
    expect(eventKindDecides('inspection.exported')).toBe(false)
    expect(eventKindExportsPack('inspection.exported')).toBe(true)
    expect(eventKindExportsPack('inspection.downloaded')).toBe(true)
  })
})

describe('the buyer file events are decisions (dbwrites pass)', () => {
  const FILE_KINDS = ['file.issued', 'file.shared', 'file.share_withdrawn']

  it('names issuing, sharing and withdrawing a buyer file as deciding kinds', () => {
    for (const kind of FILE_KINDS) {
      expect(DECIDER_EVENT_KINDS, kind).toContain(kind)
      expect(eventKindDecides(kind), kind).toBe(true)
      expect(eventKindExportsPack(kind), kind).toBe(false)
    }
    expect(eventKindDecides('file.viewed')).toBe(false)
  })

  it('lets only someone who may decide now write them through the scoped store, in their own name', async () => {
    const store = await world()
    const attempt = async (caller: Caller, kind: string, actor = caller.userId) => {
      try {
        await scopeStoreToCaller(store, caller).events.append(ORG, { ...event(kind, actor), officerOnly: false })
        return 'ok'
      } catch (error) {
        if (!(error instanceof OrgAccessError)) throw error
        return 'refused'
      }
    }
    /* Before an accepted approval nobody decides (question 283). */
    for (const kind of FILE_KINDS) expect(await attempt(officer, kind), kind).toBe('refused')
    await approve(store, officer.userId)
    for (const kind of FILE_KINDS) {
      expect(await attempt(officer, kind), kind).toBe('ok')
      expect(await attempt(deputy, kind), kind).toBe('ok')
      for (const caller of [other, owner, agent, desk]) expect(await attempt(caller, kind), `${caller.userId} ${kind}`).toBe('refused')
      /* Never in another person's name. */
      expect(await attempt(deputy, kind, officer.userId), kind).toBe('refused')
    }
    /* A newer upload waits: nobody again. */
    await upload(store, other.userId)
    for (const kind of FILE_KINDS) expect(await attempt(officer, kind), kind).toBe('refused')
  })
})

describe('one report draft per trigger key (writes pass)', () => {
  it('refuses a second report with the same key, in this organisation only, and keeps the key fixed', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const first = await store.reports.insert(officer, ORG, { ...draft, triggerKey: 'demo-key-1' })
    await expect(store.reports.insert(deputy, ORG, { ...draft, triggerKey: 'demo-key-1' })).rejects.toBeInstanceOf(ReportTriggerTakenError)
    await store.reports.insert(officer, ORG, { ...draft, triggerKey: 'demo-key-2' })
    await store.reports.insert(officer, ORG, draft)
    await store.reports.insert(officer, ORG, draft)
    await expect(store.reports.update(officer, ORG, first.id, { triggerKey: 'demo-key-3' })).rejects.toThrow(/trigger/)
    expect((await store.reports.list(officer, ORG, { triggerKey: 'demo-key-1' } as never)).map((row) => row.id)).toEqual([first.id])
  })

  it('makes one draft of two inserts started at the same moment', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const results = await Promise.allSettled([store.reports.insert(officer, ORG, { ...draft, triggerKey: 'demo-key-race' }), store.reports.insert(deputy, ORG, { ...draft, triggerKey: 'demo-key-race' })])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect((await store.reports.list(officer, ORG)).filter((row) => row.triggerKey === 'demo-key-race')).toHaveLength(1)
  })
})
