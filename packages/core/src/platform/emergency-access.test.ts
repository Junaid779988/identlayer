import { describe, expect, it } from 'vitest'
import {
  assertEmergencyGrantShape,
  EMERGENCY_ACCESS_GRANTED_EVENT,
  EMERGENCY_ACCESS_MAX_HOURS,
  EmergencyAccessHeldError,
  EmergencyAccessRefusedError,
  emergencyGrantedPayloadHash,
  emergencyGrantEnd,
  emergencyGrantStatus,
  emergencyRequestProblems,
  emergencyVisibleLength,
  liveEmergencyGrant,
  mayHoldEmergencyAccess,
  scopeStoreToEmergencyAccess,
  type EmergencyAccessRow,
} from './emergency-access'
import { createLocalStore } from './local-store'
import { maskOfficerMaterial } from './officer-mask'
import type { Caller } from './roles'
import { OrgAccessError, scopeStoreToCaller } from './scoped-store'
import { ReportAccessError, type Store } from './store'

const ORG = 'org-demo-brokerage'
const OTHER = 'org-demo-other'
const PLATFORM = 'org-demo-platform'
const START = Date.parse('2026-12-09T09:00:00.000Z')
const HOUR = 60 * 60 * 1000

const admin: Caller = { userId: 'user-demo-platform-admin', orgId: PLATFORM, role: 'admin', orgType: 'platform' }
const colleague: Caller = { userId: 'user-demo-platform-owner', orgId: PLATFORM, role: 'owner', orgType: 'platform' }
const platformViewer: Caller = { userId: 'user-demo-platform-viewer', orgId: PLATFORM, role: 'viewer', orgType: 'platform' }
const officer: Caller = { userId: 'user-demo-officer', orgId: ORG, role: 'officer', orgType: 'brokerage' }
const owner: Caller = { userId: 'user-demo-owner', orgId: ORG, role: 'owner', orgType: 'brokerage' }
const agent: Caller = { userId: 'user-demo-agent', orgId: ORG, role: 'agent', orgType: 'brokerage' }
const viewer: Caller = { userId: 'user-demo-viewer', orgId: ORG, role: 'viewer', orgType: 'brokerage' }
const brokerageAdmin: Caller = { userId: 'user-demo-admin', orgId: ORG, role: 'admin', orgType: 'brokerage' }

const REASON = 'Demo owner asked us to check a stuck filing'

interface World {
  store: Store
  clock: { at: number }
  reportId: string
}

async function world(): Promise<World> {
  const clock = { at: START }
  const store = await createLocalStore({ now: () => new Date(clock.at) })
  for (const [id, type, name] of [
    [ORG, 'brokerage', 'Demo Realty'],
    [OTHER, 'brokerage', 'Demo Other Realty'],
    [PLATFORM, 'platform', 'Demo Platform'],
  ] as const) {
    await store.organisations.insert({ id, type, name, slug: id, tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
  }
  for (const person of [admin, colleague, platformViewer, officer, owner, agent, viewer, brokerageAdmin]) {
    await store.memberships.insert(person.orgId, { userId: person.userId, role: person.role, mfaRequired: true })
  }
  await store.deals.insert(ORG, { id: 'deal-demo-1', sector: 'ae.real_estate', type: 'sale', emirate: null, community: null, unit: null, permitOrTitleReference: null, tenure: 'freehold', priceAed: null, status: 'open', agentUserId: agent.userId })
  const report = await store.reports.insert(officer, ORG, { type: 'STR', dealId: 'deal-demo-1', partyId: null, status: 'draft', triggerRuleId: null, dueAt: null, holdUntil: null, goamlReference: null, filedBy: null, filedAt: null, payload: { grounds: 'Demo grounds' } })
  await store.events.append(ORG, { subjectType: 'report', subjectId: report.id, kind: 'report.draft_created', actor: officer.userId, summary: 'Draft created', payloadHash: '0'.repeat(64), officerOnly: true })
  await store.reports.insert(officer, OTHER, { type: 'STR', dealId: null, partyId: null, status: 'draft', triggerRuleId: null, dueAt: null, holdUntil: null, goamlReference: null, filedBy: null, filedAt: null, payload: {} }).catch(() => null)
  return { store, clock, reportId: report.id }
}

async function grant(store: Store, who: Caller = admin, hours = 2, orgId = ORG, at = START): Promise<EmergencyAccessRow> {
  return store.emergencyAccess.append(orgId, { platformUserId: who.userId, reason: REASON, grantedAt: new Date(at).toISOString(), expiresAt: emergencyGrantEnd(new Date(at), hours).toISOString() })
}

describe('emergency access: the rules', () => {
  it('a grant is live from its start until just before its end', () => {
    const row = { grantedAt: '2026-12-09T09:00:00.000Z', expiresAt: '2026-12-09T10:00:00.000Z' }
    expect(emergencyGrantStatus(row, '2026-12-09T08:59:59.999Z')).toBe('not_started')
    expect(emergencyGrantStatus(row, '2026-12-09T09:00:00.000Z')).toBe('live')
    expect(emergencyGrantStatus(row, '2026-12-09T09:59:59.999Z')).toBe('live')
    expect(emergencyGrantStatus(row, '2026-12-09T10:00:00.000Z')).toBe('ended')
    expect(emergencyGrantStatus(row, 'not a time')).toBe('ended')
    expect(emergencyGrantStatus({ grantedAt: 'x', expiresAt: 'y' }, new Date(START))).toBe('ended')
  })

  it('finds only the holder\'s own live grant for that organisation', () => {
    const rows: EmergencyAccessRow[] = [
      { id: 'g1', orgId: ORG, createdAt: '', platformUserId: admin.userId, reason: REASON, grantedAt: '2026-12-09T08:00:00.000Z', expiresAt: '2026-12-09T09:00:00.000Z' },
      { id: 'g2', orgId: ORG, createdAt: '', platformUserId: colleague.userId, reason: REASON, grantedAt: '2026-12-09T08:00:00.000Z', expiresAt: '2026-12-09T12:00:00.000Z' },
      { id: 'g3', orgId: OTHER, createdAt: '', platformUserId: admin.userId, reason: REASON, grantedAt: '2026-12-09T08:00:00.000Z', expiresAt: '2026-12-09T12:00:00.000Z' },
    ]
    expect(liveEmergencyGrant(rows, admin.userId, ORG, '2026-12-09T08:30:00.000Z')?.id).toBe('g1')
    expect(liveEmergencyGrant(rows, admin.userId, ORG, '2026-12-09T09:00:00.000Z')).toBeNull()
    expect(liveEmergencyGrant(rows, colleague.userId, ORG, '2026-12-09T09:30:00.000Z')?.id).toBe('g2')
    expect(liveEmergencyGrant(rows, admin.userId, OTHER, '2026-12-09T09:30:00.000Z')?.id).toBe('g3')
  })

  it('a request needs a real one-line reason and whole hours from 1 to the ceiling', () => {
    expect(emergencyRequestProblems({ reason: REASON, hours: 1 })).toEqual([])
    expect(emergencyRequestProblems({ reason: REASON, hours: EMERGENCY_ACCESS_MAX_HOURS })).toEqual([])
    expect(emergencyRequestProblems({ reason: '   help   ', hours: 1 })).toEqual(['reason_too_short'])
    expect(emergencyRequestProblems({ reason: 'x'.repeat(501), hours: 1 })).toEqual(['reason_too_long'])
    expect(emergencyRequestProblems({ reason: 'Demo line one\nDemo line two', hours: 1 })).toEqual(['reason_one_line'])
    for (const hours of [0, -1, 1.5, EMERGENCY_ACCESS_MAX_HOURS + 1, Number.NaN]) {
      expect(emergencyRequestProblems({ reason: REASON, hours })).toEqual(['hours'])
    }
  })

  it('only owners and admins of the platform may hold a grant', () => {
    expect(mayHoldEmergencyAccess(admin)).toBe(true)
    expect(mayHoldEmergencyAccess(colleague)).toBe(true)
    expect(mayHoldEmergencyAccess(platformViewer)).toBe(false)
    for (const person of [officer, owner, agent, viewer, brokerageAdmin]) expect(mayHoldEmergencyAccess(person)).toBe(false)
  })

  it('checks a grant\'s shape as the database does', () => {
    const at = new Date(START)
    expect(() => assertEmergencyGrantShape({ reason: REASON, expiresAt: emergencyGrantEnd(at, 1).toISOString() }, at)).not.toThrow()
    expect(() => assertEmergencyGrantShape({ reason: ' short ', expiresAt: emergencyGrantEnd(at, 1).toISOString() }, at)).toThrow(EmergencyAccessRefusedError)
    expect(() => assertEmergencyGrantShape({ reason: REASON, expiresAt: at.toISOString() }, at)).toThrow(/already be over/)
    expect(() => assertEmergencyGrantShape({ reason: REASON, expiresAt: new Date(START + 24 * HOUR + 1).toISOString() }, at)).toThrow(/longer than a day/)
    expect(() => assertEmergencyGrantShape({ reason: REASON }, at)).toThrow(/needs an end/)
  })
})

describe('emergency access: the local store', () => {
  it('refuses a grant to anyone who is not platform staff, or without a real reason or a limit', async () => {
    const { store } = await world()
    for (const person of [platformViewer, officer, owner, agent, viewer, brokerageAdmin]) {
      await expect(grant(store, person)).rejects.toThrow(EmergencyAccessRefusedError)
    }
    await expect(grant(store, { ...admin, userId: 'user-demo-nobody' })).rejects.toThrow(EmergencyAccessRefusedError)
    await expect(store.emergencyAccess.append(ORG, { platformUserId: admin.userId, reason: '          ', grantedAt: '', expiresAt: emergencyGrantEnd(new Date(START), 1).toISOString() })).rejects.toThrow(EmergencyAccessRefusedError)
    await expect(grant(store, admin, 25)).rejects.toThrow(/longer than a day/)
    await expect(grant(store, admin, 0)).rejects.toThrow(/already be over/)
    await expect(grant(store, admin, 1, 'org-demo-missing')).rejects.toThrow()
    expect(await store.emergencyAccess.list(ORG)).toEqual([])
    expect((await store.events.list(officer, ORG)).some((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)).toBe(false)
  })

  it('stamps the start itself, so a grant cannot be backdated', async () => {
    const { store, clock } = await world()
    clock.at = START + 30 * 60 * 1000
    const row = await store.emergencyAccess.append(ORG, { platformUserId: admin.userId, reason: REASON, grantedAt: '2020-01-01T00:00:00.000Z', expiresAt: new Date(START + 2 * HOUR).toISOString() })
    expect(row.grantedAt).toBe(new Date(clock.at).toISOString())
  })

  it('writes the officer-only granted event to the organisation\'s own chain, with the database\'s payload hash', async () => {
    const { store } = await world()
    const row = await grant(store)
    const events = await store.events.list(officer, ORG)
    const granted = events.find((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)
    expect(granted).toMatchObject({ subjectType: 'emergency_access', subjectId: row.id, actor: admin.userId, officerOnly: true, payloadHash: emergencyGrantedPayloadHash(row) })
    expect((await store.events.verify(ORG)).ok).toBe(true)
    /* Append-only: there is nothing to change a grant with. */
    expect('update' in store.emergencyAccess).toBe(false)
    expect('remove' in store.emergencyAccess).toBe(false)
  })

  it('a platform admin reads no report and no officer-only event by default', async () => {
    const { store, reportId } = await world()
    expect(await store.reports.list(admin, ORG)).toEqual([])
    expect(await store.reports.get(admin, ORG, reportId)).toBeNull()
    expect(await store.reportFilings.list(admin, ORG)).toEqual([])
    expect(await store.events.list(admin, ORG)).toEqual([])
  })

  it('with a live grant the holder reads that organisation\'s officer-only content, and writes nothing', async () => {
    const { store, reportId } = await world()
    await grant(store)
    expect((await store.reports.list(admin, ORG)).map((row) => row.id)).toEqual([reportId])
    expect(await store.reports.get(admin, ORG, reportId)).not.toBeNull()
    expect((await store.events.list(admin, ORG)).some((event) => event.officerOnly)).toBe(true)
    await expect(store.reports.insert(admin, ORG, { type: 'STR', dealId: null, partyId: null, status: 'draft', triggerRuleId: null, dueAt: null, holdUntil: null, goamlReference: null, filedBy: null, filedAt: null, payload: {} })).rejects.toThrow(ReportAccessError)
    await expect(store.reports.update(admin, ORG, reportId, { payload: {} })).rejects.toThrow(ReportAccessError)
    await expect(store.reportFilings.append(admin, ORG, { reportId, goamlReference: 'DEMO-G-1', filedAt: new Date(START).toISOString() })).rejects.toThrow(ReportAccessError)
    await expect(store.decisions.append(admin, ORG, { subjectType: 'deal', subjectId: 'deal-demo-1', decision: 'proceed', reason: 'Demo reason' })).rejects.toThrow()
    /* Not another organisation, and not for a colleague. */
    expect(await store.reports.list(admin, OTHER)).toEqual([])
    expect(await store.reports.list(colleague, ORG)).toEqual([])
  })

  it('the grant ends on time: the next read after the end gets nothing', async () => {
    const { store, clock } = await world()
    await grant(store, admin, 1)
    clock.at = START + HOUR - 1
    expect(await store.reports.list(admin, ORG)).toHaveLength(1)
    clock.at = START + HOUR
    expect(await store.reports.list(admin, ORG)).toEqual([])
    expect(await store.events.list(admin, ORG)).toEqual([])
  })

  it('logs a read under a grant only for its holder while it lasts, and a file row never names a subject', async () => {
    const { store, clock } = await world()
    const row = await grant(store, admin, 1)
    const read = { fileId: null, emergencyAccessId: row.id, subjectType: 'report_list', subjectId: null, viewerUserId: admin.userId, viewerOrgId: PLATFORM, at: new Date(START).toISOString() }
    await expect(store.accessLog.append(ORG, read)).resolves.toMatchObject({ emergencyAccessId: row.id })
    await expect(store.accessLog.append(ORG, { ...read, viewerUserId: colleague.userId })).rejects.toThrow(EmergencyAccessRefusedError)
    await expect(store.accessLog.append(OTHER, read)).rejects.toThrow(EmergencyAccessRefusedError)
    await expect(store.accessLog.append(ORG, { fileId: 'file-demo-1', viewerUserId: officer.userId, viewerOrgId: ORG, at: read.at, subjectType: 'report', subjectId: 'x' })).rejects.toThrow(EmergencyAccessRefusedError)
    await expect(store.accessLog.append(ORG, { fileId: null, viewerUserId: officer.userId, viewerOrgId: ORG, at: read.at })).rejects.toThrow(EmergencyAccessRefusedError)
    clock.at = START + HOUR
    await expect(store.accessLog.append(ORG, read)).rejects.toThrow(EmergencyAccessRefusedError)
  })
})

describe('emergency access: the store a grant opens', () => {
  const now = (clock: { at: number }) => () => new Date(clock.at)

  it('reads nothing without a live grant, and logs nothing', async () => {
    const { store, clock, reportId } = await world()
    const view = scopeStoreToEmergencyAccess(store, admin, ORG, { now: now(clock) })
    expect(await view.reports.list(admin, ORG)).toEqual([])
    expect(await view.reports.get(admin, ORG, reportId)).toBeNull()
    expect(await view.deals.list(ORG)).toEqual([])
    expect(await view.events.list(admin, ORG)).toEqual([])
    expect(await view.organisations.get(ORG)).toBeNull()
    await expect(view.events.verify(ORG)).rejects.toThrow(OrgAccessError)
    expect(await store.accessLog.list(ORG)).toEqual([])
  })

  it('with a live grant reads that one organisation, and every read is in its access log', async () => {
    const { store, clock, reportId } = await world()
    const row = await grant(store)
    const view = scopeStoreToEmergencyAccess(store, admin, ORG, { now: now(clock) })
    expect((await view.reports.list(admin, ORG)).map((report) => report.id)).toEqual([reportId])
    expect((await view.reports.get(admin, ORG, reportId))?.id).toBe(reportId)
    expect(await view.deals.list(ORG)).toHaveLength(1)
    expect((await view.events.list(admin, ORG)).some((event) => event.officerOnly)).toBe(true)
    expect((await view.organisations.get(ORG))?.id).toBe(ORG)
    expect(await view.reports.list(admin, OTHER)).toEqual([])
    expect(await view.deals.list(OTHER)).toEqual([])
    expect(await view.organisations.get(OTHER)).toBeNull()
    const log = await store.accessLog.list(ORG)
    expect(log.map((entry) => [entry.subjectType, entry.subjectId ?? null])).toEqual([
      ['report_list', null],
      ['report', reportId],
      ['deal_list', null],
      ['event_list', null],
      ['organisation', ORG],
    ])
    expect(log.every((entry) => entry.emergencyAccessId === row.id && entry.viewerUserId === admin.userId && entry.viewerOrgId === PLATFORM && entry.fileId === null)).toBe(true)
    expect(await store.accessLog.list(OTHER)).toEqual([])
  })

  it('writes nothing, whatever the collection', async () => {
    const { store, clock, reportId } = await world()
    await grant(store)
    const view = scopeStoreToEmergencyAccess(store, admin, ORG, { now: now(clock) })
    const attempts: Array<() => Promise<unknown>> = [
      () => view.deals.insert(ORG, {} as never),
      () => view.deals.update(ORG, 'deal-demo-1', { status: 'closed' }),
      () => view.deals.remove(ORG, 'deal-demo-1'),
      () => view.parties.insert(ORG, {} as never),
      () => view.reports.insert(admin, ORG, {} as never),
      () => view.reports.update(admin, ORG, reportId, { payload: {} }),
      () => view.reportFilings.append(admin, ORG, {} as never),
      () => view.decisions.append(admin, ORG, {} as never),
      () => view.matchDecisions.append(ORG, {} as never),
      () => view.events.append(ORG, {} as never),
      () => view.accessLog.append(ORG, {} as never),
      () => view.emergencyAccess.append(ORG, {} as never),
      () => view.legalHolds.insert(ORG, {} as never),
      () => view.organisations.update(ORG, { name: 'Demo Changed' }),
      () => view.organisations.insert({} as never),
      () => view.memberships.insert(ORG, {} as never),
    ]
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow(OrgAccessError)
    expect((await store.deals.get(ORG, 'deal-demo-1'))?.status).toBe('open')
  })

  it('closes at the end of the grant, mid-session', async () => {
    const { store, clock } = await world()
    await grant(store, admin, 1)
    const view = scopeStoreToEmergencyAccess(store, admin, ORG, { now: now(clock) })
    expect(await view.reports.list(admin, ORG)).toHaveLength(1)
    clock.at = START + HOUR
    expect(await view.reports.list(admin, ORG)).toEqual([])
    expect(await view.deals.list(ORG)).toEqual([])
    expect((await store.accessLog.list(ORG)).length).toBe(1)
  })

  it('opens nothing for someone who is not platform staff, or whose claim the store does not confirm', async () => {
    const { store, clock } = await world()
    await grant(store)
    for (const person of [officer, owner, agent, platformViewer, { ...admin, userId: 'user-demo-nobody' }, { ...admin, role: 'owner' as const }, { ...admin, orgId: ORG }]) {
      const view = scopeStoreToEmergencyAccess(store, person, ORG, { now: now(clock) })
      expect(await view.deals.list(ORG)).toEqual([])
      expect(await view.reports.list(person, ORG)).toEqual([])
    }
    /* A colleague does not ride on someone else's grant. */
    expect(await scopeStoreToEmergencyAccess(store, colleague, ORG, { now: now(clock) }).deals.list(ORG)).toEqual([])
    expect(await store.accessLog.list(ORG)).toEqual([])
  })
})

describe('emergency access: no tipping off', () => {
  async function everything(view: Store, caller: Caller): Promise<string> {
    const parts: unknown[] = [
      await view.emergencyAccess.list(ORG),
      await view.accessLog.list(ORG),
      await view.events.list(caller, ORG),
      await view.reports.list(caller, ORG),
      await view.organisations.list(),
    ]
    return JSON.stringify(parts)
  }

  it('the organisation\'s officers and owner see the grant, its reason and the reads under it', async () => {
    const { store, clock } = await world()
    const row = await grant(store)
    await scopeStoreToEmergencyAccess(store, admin, ORG, { now: () => new Date(clock.at) }).reports.list(admin, ORG)
    for (const person of [officer, owner]) {
      const view = scopeStoreToCaller(store, person)
      expect((await view.emergencyAccess.list(ORG)).map((item) => item.reason)).toEqual([REASON])
      expect((await view.accessLog.list(ORG)).filter((item) => item.emergencyAccessId === row.id)).toHaveLength(1)
      expect((await view.events.list(person, ORG)).some((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)).toBe(true)
    }
  })

  it('agents, viewers and admins of the organisation learn nothing of a grant or what was read', async () => {
    const { store, clock } = await world()
    const row = await grant(store)
    await scopeStoreToEmergencyAccess(store, admin, ORG, { now: () => new Date(clock.at) }).reports.list(admin, ORG)
    for (const person of [agent, viewer, brokerageAdmin]) {
      const view = maskOfficerMaterial(scopeStoreToCaller(store, person))
      const seen = await everything(view, person)
      expect(seen).not.toContain(row.id)
      expect(seen).not.toContain(REASON)
      expect(seen).not.toContain('emergency')
      expect(seen).not.toContain('report')
      const [entry] = (await store.accessLog.list(ORG))
      expect(await view.accessLog.get(ORG, entry!.id)).toBeNull()
      expect(await view.emergencyAccess.get(ORG, row.id)).toBeNull()
    }
  })

  it('platform staff and other organisations read nothing of it through their own store', async () => {
    const { store, clock } = await world()
    const row = await grant(store)
    await scopeStoreToEmergencyAccess(store, admin, ORG, { now: () => new Date(clock.at) }).reports.list(admin, ORG)
    for (const person of [colleague, platformViewer, admin]) {
      const view = maskOfficerMaterial(scopeStoreToCaller(store, person))
      const seen = await everything(view, person)
      expect(seen).not.toContain(row.id)
      expect(seen).not.toContain(REASON)
    }
  })

  it('nobody inside the organisation can forge a grant or a read under one', async () => {
    const { store } = await world()
    const row = await grant(store)
    for (const person of [officer, owner, agent, brokerageAdmin]) {
      const view = scopeStoreToCaller(store, person)
      await expect(view.emergencyAccess.append(ORG, { platformUserId: admin.userId, reason: REASON, grantedAt: '', expiresAt: emergencyGrantEnd(new Date(START), 1).toISOString() })).rejects.toThrow(OrgAccessError)
      await expect(view.accessLog.append(ORG, { fileId: null, emergencyAccessId: row.id, subjectType: 'report', subjectId: null, viewerUserId: person.userId, viewerOrgId: ORG, at: '' })).rejects.toThrow(OrgAccessError)
      const masked = maskOfficerMaterial(view)
      await expect(masked.emergencyAccess.append(ORG, {} as never)).rejects.toThrow(OrgAccessError)
    }
  })
})

describe('emergency access: review additions', () => {
  it('a reason counts only the characters a reader can see, as the database does (app.visible_length)', () => {
    const at = new Date(START)
    const end = emergencyGrantEnd(at, 1).toISOString()
    for (const reason of ['​'.repeat(12), ' ​⁠﻿　᠎'.repeat(3), `Demo${'‍'.repeat(10)}`]) {
      expect(emergencyRequestProblems({ reason, hours: 1 })).toContain('reason_too_short')
      expect(() => assertEmergencyGrantShape({ reason, expiresAt: end }, at)).toThrow(EmergencyAccessRefusedError)
    }
    expect(emergencyVisibleLength(' Demo​check ')).toBe(9)
  })

  it('the local store refuses a grant whose reason nobody can see', async () => {
    const { store } = await world()
    await expect(
      store.emergencyAccess.append(ORG, { platformUserId: admin.userId, reason: '​'.repeat(12), grantedAt: '', expiresAt: emergencyGrantEnd(new Date(START), 1).toISOString() }),
    ).rejects.toThrow(EmergencyAccessRefusedError)
  })

  it('a holder reads the access log of the organisation without a colleague\'s emergency reads, as the database allows', async () => {
    const { store, clock } = await world()
    await grant(store, colleague)
    const mine = await grant(store, admin)
    const theirs = scopeStoreToEmergencyAccess(store, colleague, ORG, { now: () => new Date(clock.at) })
    await theirs.deals.list(ORG)
    const view = scopeStoreToEmergencyAccess(store, admin, ORG, { now: () => new Date(clock.at) })
    await view.deals.list(ORG)
    const rows = await view.accessLog.list(ORG)
    expect(rows.filter((row) => row.viewerUserId === colleague.userId)).toEqual([])
    expect(rows.some((row) => row.emergencyAccessId === mine.id)).toBe(true)
    const colleagueRead = (await store.accessLog.list(ORG)).find((row) => row.viewerUserId === colleague.userId)
    expect(colleagueRead).toBeDefined()
    expect(await view.accessLog.get(ORG, colleagueRead!.id)).toBeNull()
  })
})

describe('emergency access: one live grant per person per organisation', () => {
  it('refuses a second grant that overlaps a live one of the same person for the same organisation, and writes nothing for it', async () => {
    const { store, clock } = await world()
    await grant(store, admin, 2)
    clock.at = START + 30 * 60 * 1000
    await expect(grant(store, admin, 1, ORG, clock.at)).rejects.toThrow(EmergencyAccessHeldError)
    expect(await store.emergencyAccess.list(ORG)).toHaveLength(1)
    expect((await store.events.list(officer, ORG)).filter((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)).toHaveLength(1)
  })

  it('refuses the second of two requests made at the same moment', async () => {
    const { store } = await world()
    const outcomes = await Promise.allSettled(Array.from({ length: 6 }, () => grant(store, admin, 1)))
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1)
    for (const outcome of outcomes) if (outcome.status === 'rejected') expect(outcome.reason).toBeInstanceOf(EmergencyAccessHeldError)
    expect(await store.emergencyAccess.list(ORG)).toHaveLength(1)
  })

  it('allows a colleague, another organisation, and a new grant once the first has ended', async () => {
    const { store, clock } = await world()
    await grant(store, admin, 1)
    await grant(store, colleague, 1)
    await grant(store, admin, 1, OTHER)
    clock.at = START + HOUR
    await grant(store, admin, 1, ORG, clock.at)
    expect(await store.emergencyAccess.list(ORG)).toHaveLength(3)
  })

  it('a held grant is not a refusal of the person: the error is its own kind', () => {
    expect(new EmergencyAccessHeldError()).not.toBeInstanceOf(EmergencyAccessRefusedError)
  })
})
