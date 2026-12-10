/**
 * Emergency access for platform staff (brief, section 5): refusals, the time
 * limit, the audit log, read only, and no tipping off.
 */
import { EMERGENCY_ACCESS_GRANTED_EVENT, isEmergencyRead, type Caller } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS, PERSONAS, type PersonaId } from '../personas'
import {
  emergencyAccessForOfficer,
  emergencyAccessForPlatform,
  emergencyRecordForPlatform,
  eventsForOfficer,
  requestEmergencyAccess,
  UseCaseError,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
const REASON = 'Demo owner asked us to check a stuck filing'
const HOUR = 60 * 60 * 1000
const OFFICER: Caller = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer', orgType: 'brokerage' }
const ADMIN: Caller = { userId: 'user-demo-platform-admin', orgId: DEMO_ORGS.platform.id, role: 'admin', orgType: 'platform' }

async function code(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
  return 'ok'
}

describe('emergency access', () => {
  let h: Harness
  let admin: Ctx

  /** Moves the request time and the store's clock together, as the real clock does. */
  function at(ms: number) {
    h.now = new Date(ms)
    h.host.setNow(h.now)
    admin = h.as('platform-admin')
  }

  beforeEach(async () => {
    h = await seededHarness()
    at(h.now.getTime())
  })

  async function reportIds(): Promise<string[]> {
    return (await h.host.store.reports.list(OFFICER, REALTY)).map((row) => row.id)
  }

  it('platform staff read no customer record by default: no grant, not found', async () => {
    expect(admin.emergencyReader).toBeDefined()
    const reader = admin.emergencyReader!(REALTY)
    expect(await reader.reports.list(ADMIN, REALTY)).toEqual([])
    expect(await reader.parties.list(REALTY)).toEqual([])
    expect(await code(() => emergencyRecordForPlatform(admin, { grantId: 'no-such-grant' }))).toBe('not_found')
    /* Their ordinary store reads nothing of the organisation either. */
    expect(await admin.store.parties.list(REALTY)).toEqual([])
    expect(await admin.store.reports.list(ADMIN, REALTY)).toEqual([])
  })

  it('refuses everyone who is not platform staff, and writes nothing', async () => {
    const others = PERSONAS.filter((persona) => persona.id !== 'platform-admin').map((persona) => persona.id as PersonaId)
    for (const persona of others) {
      const ctx = h.as(persona)
      expect(ctx.emergencyReader).toBeUndefined()
      expect(await code(() => requestEmergencyAccess(ctx, { orgId: REALTY, reason: REASON, hours: 1 }))).toBe('not_permitted')
      expect(await code(() => emergencyAccessForPlatform(ctx))).toBe('not_permitted')
      expect(await code(() => emergencyRecordForPlatform(ctx, { grantId: 'x' }))).toBe('not_permitted')
    }
    expect(await h.system.emergencyGrants()).toEqual([])
  })

  it('needs a written reason and a time limit of 1 to 24 hours, and a real organisation that is not the platform', async () => {
    for (const reason of ['', '   short  ', 'x'.repeat(501), 'Demo line one\nDemo line two']) {
      expect(await code(() => requestEmergencyAccess(admin, { orgId: REALTY, reason, hours: 1 }))).toBe('invalid_input')
    }
    for (const hours of [0, -1, 25, 1.5, Number.NaN]) {
      expect(await code(() => requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours }))).toBe('invalid_input')
    }
    expect(await code(() => requestEmergencyAccess(admin, { orgId: 'org-demo-missing', reason: REASON, hours: 1 }))).toBe('not_found')
    expect(await code(() => requestEmergencyAccess(admin, { orgId: DEMO_ORGS.platform.id, reason: REASON, hours: 1 }))).toBe('not_found')
    expect(await h.system.emergencyGrants()).toEqual([])
  })

  it('takes a grant with a reason and an end, writes the officer-only event to the customer\'s chain and a line to the platform\'s record', async () => {
    const result = await requestEmergencyAccess(admin, { orgId: REALTY, reason: `  ${REASON}  `, hours: 4 })
    expect(result.expiresAt).toBe(new Date(h.now.getTime() + 4 * HOUR).toISOString())
    expect(result.next).toBe(`/admin/emergency/${result.grantId}`)
    const [grant] = await h.system.emergencyGrants()
    expect(grant).toMatchObject({ id: result.grantId, orgId: REALTY, platformUserId: 'user-demo-platform-admin', reason: REASON, grantedAt: h.now.toISOString() })
    const officer = h.as('officer')
    const granted = (await officer.store.events.list(null as never, REALTY)).filter((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)
    expect(granted).toHaveLength(1)
    expect(granted[0]).toMatchObject({ officerOnly: true, subjectId: result.grantId })
    const platformLine = (await admin.store.events.list(null as never, DEMO_ORGS.platform.id)).find((event) => event.kind === 'platform.emergency_access.granted')
    expect(platformLine?.summary).toBe('Emergency access taken by the platform team')
    expect(JSON.stringify(platformLine)).not.toContain(REASON)
    /* Never extended or doubled while live. */
    expect(await code(() => requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 }))).toBe('conflict')
    const list = await emergencyAccessForPlatform(admin)
    expect(list.grants).toHaveLength(1)
    expect(list.grants[0]).toMatchObject({ orgName: 'Demo Realty', mine: true, status: 'live', holderName: 'Adam Demo' })
    expect(list.organisations.some((org) => org.id === DEMO_ORGS.platform.id)).toBe(false)
  })

  it('opens the record read only, with officer-only content, and logs every read in the customer\'s access log', async () => {
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    const record = await emergencyRecordForPlatform(admin, { grantId })
    const expected = await reportIds()
    expect(expected.length).toBeGreaterThan(0)
    expect(record.organisation.name).toBe('Demo Realty')
    expect(record.reports.map((row) => row.id).sort()).toEqual([...expected].sort())
    expect(record.events.some((event) => event.officerOnly)).toBe(true)
    expect(record.counts.parties).toBeGreaterThan(0)
    const reads = (await h.host.store.accessLog.list(REALTY)).filter(isEmergencyRead)
    expect(reads.map((read) => read.subjectType)).toEqual(['organisation', 'report_list', 'report_filing_list', 'event_list', 'party_list', 'deal_list'])
    expect(reads.every((read) => read.emergencyAccessId === grantId && read.viewerUserId === 'user-demo-platform-admin' && read.at === h.now.toISOString())).toBe(true)
    /* Read only: the reader refuses every write, whatever the collection. */
    const reader = admin.emergencyReader!(REALTY)
    await expect(reader.deals.update(REALTY, 'x', { status: 'cleared' })).rejects.toThrow()
    await expect(reader.reports.update(null as never, REALTY, expected[0]!, { payload: {} })).rejects.toThrow()
    await expect(reader.events.append(REALTY, {} as never)).rejects.toThrow()
  })

  it('expires: after the end the record is not found and nothing more is read or logged', async () => {
    const start = h.now.getTime()
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    at(start + HOUR - 1)
    await emergencyRecordForPlatform(admin, { grantId })
    const before = (await h.host.store.accessLog.list(REALTY)).filter(isEmergencyRead).length
    at(start + HOUR)
    expect(await code(() => emergencyRecordForPlatform(admin, { grantId }))).toBe('not_found')
    expect(await admin.emergencyReader!(REALTY).reports.list(null as never, REALTY)).toEqual([])
    expect((await h.host.store.accessLog.list(REALTY)).filter(isEmergencyRead).length).toBe(before)
    expect((await emergencyAccessForPlatform(admin)).grants[0]?.status).toBe('ended')
    /* A new grant is a new reason and a new record line. */
    const again = await requestEmergencyAccess(admin, { orgId: REALTY, reason: 'Demo second look at the same filing', hours: 1 })
    expect(again.grantId).not.toBe(grantId)
  })

  it('a grant opens only its own organisation, for its own holder', async () => {
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    expect(await admin.emergencyReader!(DEMO_ORGS.estates.id).parties.list(DEMO_ORGS.estates.id)).toEqual([])
    expect(await admin.emergencyReader!(REALTY).parties.list(DEMO_ORGS.estates.id)).toEqual([])
    /* A colleague on the platform team does not ride on it. */
    await h.host.store.memberships.insert(DEMO_ORGS.platform.id, { userId: 'user-demo-platform-colleague', role: 'owner', mfaRequired: true })
    const colleague = buildUserCtx(h.base(), { userId: 'user-demo-platform-colleague', orgId: DEMO_ORGS.platform.id, role: 'owner', orgType: 'platform' })
    expect(await code(() => emergencyRecordForPlatform(colleague, { grantId }))).toBe('not_found')
    expect(await colleague.emergencyReader!(REALTY).parties.list(REALTY)).toEqual([])
  })

  it('the customer\'s owner and officers see the grant, its reason, its end and each read; the managed desk\'s named officer sees it for a client', async () => {
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 2 })
    await emergencyRecordForPlatform(admin, { grantId })
    for (const persona of ['officer', 'deputy', 'owner'] as const) {
      const lines = await emergencyAccessForOfficer(h.as(persona))
      expect(lines).toHaveLength(1)
      expect(lines[0]).toMatchObject({ id: grantId, reason: REASON, holderName: 'Adam Demo', status: 'live', expiresAt: new Date(h.now.getTime() + 2 * HOUR).toISOString() })
      expect(lines[0]!.reads.map((read) => read.subjectType)).toContain('report_list')
    }
    /* The audit timeline shows the officer-only granted event to them. */
    const timeline = await eventsForOfficer(h.as('officer'), {})
    expect(JSON.stringify(timeline)).toContain(EMERGENCY_ACCESS_GRANTED_EVENT)
  })

  it('no tipping off: nobody outside compliance learns of a grant, its reason or what was read', async () => {
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 2 })
    await emergencyRecordForPlatform(admin, { grantId })
    const outsiders: PersonaId[] = ['agent', 'agent-2', 'viewer', 'developer-owner', 'developer-member', 'dealer-sales', 'csp-staff', 'auditors-staff']
    for (const persona of outsiders) {
      const ctx = h.as(persona)
      expect(await code(() => emergencyAccessForOfficer(ctx))).toBe('not_permitted')
      const seen = JSON.stringify([
        await ctx.store.emergencyAccess.list(REALTY),
        await ctx.store.accessLog.list(REALTY),
        await ctx.store.events.list(null as never, REALTY),
      ])
      expect(seen).not.toContain(grantId)
      expect(seen).not.toContain(REASON)
      expect(seen).not.toContain('emergency')
    }
    /* Not the platform admin either, through their ordinary store or their platform list beyond their own grant line. */
    const ordinary = JSON.stringify([await admin.store.accessLog.list(REALTY), await admin.store.events.list(null as never, REALTY), await admin.store.emergencyAccess.list(REALTY)])
    expect(ordinary).not.toContain(grantId)
    /* A link holder and a webhook neither. */
    const system = h.asSystem(REALTY)
    expect(JSON.stringify([await system.store.emergencyAccess.list(REALTY), await system.store.accessLog.list(REALTY), await system.store.events.list(null as never, REALTY)])).not.toContain(grantId)
  })

  it('nobody inside the organisation can forge a grant, a granted event or a read', async () => {
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    for (const persona of ['officer', 'owner', 'agent'] as const) {
      const ctx = h.as(persona)
      await expect(ctx.store.emergencyAccess.append(REALTY, { platformUserId: 'user-demo-platform-admin', reason: REASON, grantedAt: '', expiresAt: new Date(h.now.getTime() + HOUR).toISOString() })).rejects.toThrow()
      await expect(ctx.store.events.append(REALTY, { subjectType: 'emergency_access', subjectId: grantId, kind: EMERGENCY_ACCESS_GRANTED_EVENT, actor: ctx.caller.kind === 'user' ? ctx.caller.userId : 'x', summary: 'Emergency access granted to a platform admin', payloadHash: '0'.repeat(64), officerOnly: true })).rejects.toThrow()
      await expect(ctx.store.accessLog.append(REALTY, { fileId: null, emergencyAccessId: grantId, subjectType: 'report', subjectId: null, viewerUserId: 'user-demo-platform-admin', viewerOrgId: DEMO_ORGS.platform.id, at: h.now.toISOString() })).rejects.toThrow()
    }
    expect((await h.system.emergencyGrants()).length).toBe(1)
  })
})
