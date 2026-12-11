/**
 * Every officer write follows the decider rule in the local store and the
 * caller-scoped store (writes pass, 11 December 2026), as the database does
 * (supabase/migrations/20261211121500_every_decider_write.sql): decisions,
 * match decisions, filings, legal holds, a report marked ready, events that
 * record a decision, the inspection pack's files and events, and (store pass)
 * buyer files, their PDFs and shares. Who decides
 * is core decidersOf (./deciders.ts). Also: one report draft per trigger key.
 */
import { describe, expect, it } from 'vitest'
import { DECIDER_EVENT_KINDS, eventKindDecides, eventKindExportsPack } from './deciders'
import { hashCanonical } from './hash'
import { createLocalStore, localStoreAtomically } from './local-store'
import type { Caller } from './roles'
import { OrgAccessError, scopeStoreToCaller } from './scoped-store'
import { DecisionRefusedError, IssuedFileRefusedError, ReportAccessError, ReportFiledError, ReportTriggerTakenError, type ReportRow, type Store } from './store'

const ORG = 'org-writes'
const DESK = 'org-writes-desk'
const who = (userId: string, role: Caller['role'], orgId = ORG, orgType: Caller['orgType'] = 'brokerage'): Caller => ({ userId, orgId, role, orgType })
const officer = who('writes-officer', 'officer')
const other = who('writes-other', 'officer')
const deputy = who('writes-deputy', 'deputy_officer')
const owner = who('writes-owner', 'owner')
const agent = who('writes-agent', 'agent')
const desk = who('writes-desk', 'officer', DESK, 'managed_service')

const org = (id: string, type: 'brokerage' | 'managed_service' | 'developer') => ({ id, type, name: `Demo ${id}`, slug: id, tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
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
  /* The developer a buyer file is shared with, and the buyer's consent a share names (the local store keeps the database's share rules since the shares pass). */
  await store.organisations.insert(org('org-writes-developer', 'developer'))
  consentHash = (await store.events.append(ORG, { subjectType: 'party', subjectId: 'party-writes', kind: 'consent.share_with_developer', actor: 'link:demo-writes', summary: 'Demo consent', payloadHash: hashCanonical({ consent: true }), officerOnly: false })).hash
  return store
}
let consentHash = ''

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
    () => scoped.files.append(caller, ORG, pack(caller.userId) as never),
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

  it('leaves other events to every writer as before', async () => {
    const store = await world()
    await scopeStoreToCaller(store, agent).events.append(ORG, { ...event('party.submitted', agent.userId), officerOnly: false })
    await scopeStoreToCaller(store, other).events.append(ORG, event('note.added', other.userId))
  })
})

/*
 * Buyer files, their PDFs and shares in the local store itself (store pass,
 * 11 December 2026), as the database since the review of the dbwrites pass
 * (20261211193000_buyer_file_rows_by_decider.sql): the person who issues or
 * shares decides now; the inspection pack also by the brokerage's owner.
 */
describe('issued files and shares follow the decider rule in the local store itself', () => {
  const buyerFile = (kind = 'buyer_file') => ({ kind, subjectId: 'party-writes', manifest: { version: 1 } as never, rootHash: hashCanonical({ kind, tick: tick++ }), storagePath: `files/${ORG}/${tick}`, retainUntil: null })
  const share = (fileId: string) => ({ fileId, toOrgId: 'org-writes-developer', consentEventId: consentHash })

  it('issues a buyer file and its PDF only as someone who may decide now', async () => {
    const store = await world()
    await expect(store.files.append(officer, ORG, buyerFile())).rejects.toBeInstanceOf(IssuedFileRefusedError)
    await approve(store, officer.userId)
    const file = await store.files.append(officer, ORG, buyerFile())
    expect((await store.files.append(deputy, ORG, { ...buyerFile('buyer_file_pdf'), subjectId: file.id })).kind).toBe('buyer_file_pdf')
    for (const caller of [other, owner, agent, desk]) {
      await expect(store.files.append(caller, ORG, buyerFile())).rejects.toBeInstanceOf(IssuedFileRefusedError)
      await expect(store.files.append(caller, ORG, { ...buyerFile('buyer_file_pdf'), subjectId: file.id })).rejects.toBeInstanceOf(IssuedFileRefusedError)
    }
    /* A caller is only a claim: a role the store does not hold counts for nothing. */
    await expect(store.files.append({ ...agent, role: 'officer' }, ORG, buyerFile())).rejects.toBeInstanceOf(IssuedFileRefusedError)
    await upload(store, other.userId)
    await expect(store.files.append(officer, ORG, buyerFile())).rejects.toBeInstanceOf(IssuedFileRefusedError)
    expect(await store.files.list(ORG)).toHaveLength(2)
  })

  it('takes the inspection pack from the decider or the brokerage owner only', async () => {
    const store = await world()
    expect((await store.files.append(owner, ORG, pack(owner.userId) as never)).kind).toBe('inspection_pack')
    await expect(store.files.append(officer, ORG, pack(officer.userId) as never)).rejects.toBeInstanceOf(IssuedFileRefusedError)
    await approve(store, officer.userId)
    expect((await store.files.append(officer, ORG, pack(officer.userId) as never)).kind).toBe('inspection_pack')
    for (const caller of [other, agent, desk]) await expect(store.files.append(caller, ORG, pack(caller.userId) as never)).rejects.toBeInstanceOf(IssuedFileRefusedError)
  })

  it('records a share in the name of the decider who makes it, whoever it claims', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const file = await store.files.append(officer, ORG, buyerFile())
    const made = await store.shares.append(officer, ORG, { ...share(file.id), sharedBy: other.userId } as never)
    expect(made.sharedBy).toBe(officer.userId)
    for (const caller of [other, owner, agent, desk]) await expect(store.shares.append(caller, ORG, share(file.id))).rejects.toBeInstanceOf(IssuedFileRefusedError)
    await upload(store, other.userId)
    await expect(store.shares.append(officer, ORG, share(file.id))).rejects.toBeInstanceOf(IssuedFileRefusedError)
    expect(await store.shares.list(ORG)).toHaveLength(1)
  })

  it('refuses the same people through the caller-scoped store, as the bound caller', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const file = await scopeStoreToCaller(store, officer).files.append(other, ORG, buyerFile())
    await expect(scopeStoreToCaller(store, other).files.append(officer, ORG, buyerFile())).rejects.toBeInstanceOf(OrgAccessError)
    await expect(scopeStoreToCaller(store, other).shares.append(officer, ORG, share(file.id))).rejects.toBeInstanceOf(OrgAccessError)
    expect((await scopeStoreToCaller(store, deputy).shares.append(officer, ORG, share(file.id))).sharedBy).toBe(deputy.userId)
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
    let n = 0
    const attempt = async (caller: Caller, kind: string, actor = caller.userId) => {
      try {
        /* Each about its own subject: a share is withdrawn once (ShareWithdrawnError). */
        await scopeStoreToCaller(store, caller).events.append(ORG, { ...event(kind, actor), subjectId: `subject-${n++}`, officerOnly: false })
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

/*
 * Review of the store pass (11 December 2026): every decider write of the
 * local store reads the rule after its wait for another request's open
 * transaction, with no await before the write, as the database reads it
 * after app.lock_deciders. Before, decisions.append, reportFilings.append and
 * reports.update (marking ready) read it before the wait: a decider who
 * passed the check while a transaction was about to record a newer upload
 * wrote once it committed, though the rule no longer named them.
 */
describe('the local store reads the decider rule after it waits for an open write', () => {
  /** Runs `write` while another request's transaction is open; that transaction records a newer upload only after `write` has started. */
  async function racedWithUpload(store: Store, write: () => Promise<unknown>): Promise<unknown> {
    const atomically = localStoreAtomically(store)
    if (atomically === null) throw new Error('no local transactions')
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const open = atomically(async () => {
      await gate
      await upload(store, other.userId)
    })
    const attempt = write().then(
      () => 'written',
      (error: unknown) => error,
    )
    await new Promise((resolve) => setTimeout(resolve, 5))
    release()
    await open
    return attempt
  }

  it('refuses a decision when a newer upload is committed while it waits', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const outcome = await racedWithUpload(store, () => store.decisions.append(officer, ORG, { subjectType: 'party', subjectId: 'party-writes', decision: 'proceed', reason: 'Demo reason', officerUserId: officer.userId } as never))
    expect(outcome).toBeInstanceOf(DecisionRefusedError)
    expect(await store.decisions.list(ORG)).toEqual([])
  })

  it('refuses a filing when a newer upload is committed while it waits', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const report = await store.reports.insert(officer, ORG, draft)
    await store.reports.update(officer, ORG, report.id, { status: 'ready' })
    const outcome = await racedWithUpload(store, () => store.reportFilings.append(officer, ORG, { reportId: report.id, goamlReference: 'DEMO-GOAML-RACE', filedBy: officer.userId, filedAt: '2026-12-11T09:00:00.000Z' } as never))
    expect(outcome).toBeInstanceOf(ReportFiledError)
    expect(await store.reportFilings.list(deputy, ORG)).toEqual([])
    expect((await store.reports.get(deputy, ORG, report.id))?.status).toBe('ready')
  })

  it('refuses marking a report ready when a newer upload is committed while it waits', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const report = await store.reports.insert(officer, ORG, draft)
    const outcome = await racedWithUpload(store, () => store.reports.update(officer, ORG, report.id, { status: 'ready' }))
    expect(outcome).toBeInstanceOf(ReportAccessError)
    expect((await store.reports.get(deputy, ORG, report.id))?.status).toBe('draft')
  })

  it('refuses a buyer file and a share when a newer upload is committed while they wait', async () => {
    const store = await world()
    await approve(store, officer.userId)
    const file = await store.files.append(officer, ORG, { kind: 'buyer_file', subjectId: 'party-writes', manifest: { version: 1 } as never, rootHash: hashCanonical({ race: 1 }), storagePath: `files/${ORG}/race-1`, retainUntil: null })
    const filed = await racedWithUpload(store, () => store.files.append(officer, ORG, { kind: 'buyer_file', subjectId: 'party-writes', manifest: { version: 1 } as never, rootHash: hashCanonical({ race: 2 }), storagePath: `files/${ORG}/race-2`, retainUntil: null }))
    expect(filed).toBeInstanceOf(IssuedFileRefusedError)
    const store2 = await world()
    await approve(store2, officer.userId)
    const file2 = await store2.files.append(officer, ORG, { kind: 'buyer_file', subjectId: 'party-writes', manifest: { version: 1 } as never, rootHash: hashCanonical({ race: 3 }), storagePath: `files/${ORG}/race-3`, retainUntil: null })
    const shared = await racedWithUpload(store2, () => store2.shares.append(officer, ORG, { fileId: file2.id, toOrgId: 'org-writes-developer', consentEventId: consentHash }))
    expect(shared).toBeInstanceOf(IssuedFileRefusedError)
    expect(await store.files.list(ORG)).toEqual([file])
  })

  it('keeps one report draft per trigger key when the other draft is written by an open transaction', async () => {
    const store = await world()
    const atomically = localStoreAtomically(store)!
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const open = atomically(async () => {
      await gate
      await store.reports.insert(deputy, ORG, { ...draft, triggerKey: 'demo-key-open' })
    })
    const outside = store.reports.insert(officer, ORG, { ...draft, triggerKey: 'demo-key-open' }).then(() => 'written', (error: unknown) => error)
    await new Promise((resolve) => setTimeout(resolve, 5))
    release()
    await open
    expect(await outside).toBeInstanceOf(ReportTriggerTakenError)
    expect((await store.reports.list(officer, ORG)).filter((row) => row.triggerKey === 'demo-key-open')).toHaveLength(1)
  })
})
