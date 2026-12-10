/**
 * Adversarial review of emergency access for platform staff (brief, section
 * 5). Each test tries to break a ground rule: a reason nobody can read, staff
 * reading a customer's records by default, a grant that outlives the
 * holder's platform role, a holder reading colleagues' reads, the customer's
 * own admin learning of a grant, and a forged grant history.
 */
import { EMERGENCY_ACCESS_GRANTED_EVENT, isEmergencyRead, type Caller, type Store } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import { EMERGENCY_RECORD_EVENTS } from './emergencyAccess'
import { emergencyAccessForOfficer, emergencyAccessForPlatform, emergencyRecordForPlatform, requestEmergencyAccess, UseCaseError, type Ctx } from './index'

const REALTY = DEMO_ORGS.realty.id
const PLATFORM = DEMO_ORGS.platform.id
const REASON = 'Demo owner asked us to check a stuck filing'
const ADMIN: Caller = { userId: 'user-demo-platform-admin', orgId: PLATFORM, role: 'admin', orgType: 'platform' }

async function code(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return error instanceof Error ? error.name : 'error'
  }
  return 'ok'
}

describe('emergency access, adversarial review', () => {
  let h: Harness
  let admin: Ctx

  beforeEach(async () => {
    h = await seededHarness()
    h.host.setNow(h.now)
    admin = h.as('platform-admin')
  })

  async function emergencyReads(): Promise<number> {
    return (await h.host.store.accessLog.list(REALTY)).filter(isEmergencyRead).length
  }

  it('a reason made only of characters nobody can see is not a written reason, and nothing is written', async () => {
    for (const reason of ['​'.repeat(12), ' ​⁠﻿'.repeat(4), `Demo${'​'.repeat(10)}`]) {
      expect(await code(() => requestEmergencyAccess(admin, { orgId: REALTY, reason, hours: 1 }))).toBe('invalid_input')
    }
    expect(await h.system.emergencyGrants()).toEqual([])
  })

  it('platform staff read nothing of a customer through their ordinary store, in any collection', async () => {
    await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    const store = admin.store as unknown as Record<string, { list?: (...args: unknown[]) => Promise<unknown[]> }>
    const callerFirst = new Set(['reports', 'reportFilings', 'events'])
    for (const [name, collection] of Object.entries(store)) {
      if (name === 'organisations' || typeof collection.list !== 'function') continue
      const rows = callerFirst.has(name) ? await collection.list(ADMIN, REALTY) : await collection.list(REALTY)
      expect([name, rows]).toEqual([name, []])
    }
    /* None of those reads was logged as an emergency read: they were not reads. */
    expect(await emergencyReads()).toBe(0)
  })

  it('a grant closes as soon as its holder is no longer platform staff, with nothing read or logged', async () => {
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 4 })
    const [membership] = await h.host.store.memberships.list(PLATFORM, { userId: ADMIN.userId })
    await h.host.store.memberships.remove(PLATFORM, membership!.id)
    expect(await code(() => emergencyRecordForPlatform(admin, { grantId }))).toBe('not_found')
    expect(await admin.emergencyReader!(REALTY).reports.list(ADMIN, REALTY)).toEqual([])
    expect(await emergencyReads()).toBe(0)
  })

  it('a holder does not read a colleague\'s emergency reads, or the customer\'s whole access log, through their grant', async () => {
    await h.host.store.memberships.insert(PLATFORM, { userId: 'user-demo-platform-colleague', role: 'owner', mfaRequired: true })
    const colleague = buildUserCtx(h.base(), { userId: 'user-demo-platform-colleague', orgId: PLATFORM, role: 'owner', orgType: 'platform' })
    const theirs = await requestEmergencyAccess(colleague, { orgId: REALTY, reason: 'Demo colleague checks a stuck filing', hours: 1 })
    await emergencyRecordForPlatform(colleague, { grantId: theirs.grantId })
    const mine = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    const rows = await admin.emergencyReader!(REALTY).accessLog.list(REALTY)
    expect(rows.some((row) => row.emergencyAccessId === theirs.grantId)).toBe(false)
    /* Their own reads stay theirs to see, as the database allows. */
    await emergencyRecordForPlatform(admin, { grantId: mine.grantId })
    const again = await admin.emergencyReader!(REALTY).accessLog.list(REALTY)
    expect(again.filter(isEmergencyRead).every((row) => row.viewerUserId === ADMIN.userId)).toBe(true)
    expect(again.some((row) => row.emergencyAccessId === mine.grantId)).toBe(true)
  })

  it('the customer\'s own admin learns nothing of a grant, its reason or its reads', async () => {
    await h.host.store.memberships.insert(REALTY, { userId: 'user-demo-realty-admin', role: 'admin', mfaRequired: true })
    const realtyAdmin = buildUserCtx(h.base(), { userId: 'user-demo-realty-admin', orgId: REALTY, role: 'admin', orgType: 'brokerage' })
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    await emergencyRecordForPlatform(admin, { grantId })
    expect(await code(() => emergencyAccessForOfficer(realtyAdmin))).toBe('not_permitted')
    const seen = JSON.stringify([
      await realtyAdmin.store.emergencyAccess.list(REALTY),
      await realtyAdmin.store.accessLog.list(REALTY),
      await realtyAdmin.store.events.list(null as never, REALTY),
    ])
    expect(seen).not.toContain(grantId)
    expect(seen).not.toContain(REASON)
    expect(seen).not.toContain('emergency')
  })

  it('the client\'s named officer at the managed desk sees the grant; an officer who only assists does not', async () => {
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    await h.host.store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: REALTY, userId: 'user-demo-managed-officer', namedAsOfficer: true })
    const lines = await emergencyAccessForOfficer(h.as('managed-officer', REALTY))
    expect(lines.map((line) => line.id)).toEqual([grantId])
    expect(lines[0]?.reason).toBe(REASON)
  })

  it('nobody inside the organisation writes an event about a grant, whatever its kind', async () => {
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    for (const persona of ['officer', 'owner'] as const) {
      const ctx = h.as(persona)
      const actor = ctx.caller.kind === 'user' ? ctx.caller.userId : 'x'
      await expect(
        ctx.store.events.append(REALTY, { subjectType: 'emergency_access', subjectId: grantId, kind: 'note.added', actor, summary: 'Demo ended early', payloadHash: '0'.repeat(64), officerOnly: true }),
      ).rejects.toThrow()
    }
    const events = await h.host.store.events.list({ userId: 'user-demo-officer', orgId: REALTY, role: 'officer', orgType: 'brokerage' }, REALTY)
    expect(events.filter((event) => event.subjectType === 'emergency_access').map((event) => event.kind)).toEqual([EMERGENCY_ACCESS_GRANTED_EVENT])
  })

  it('the platform list of grants is for platform staff only, and a grant for another platform organisation is refused', async () => {
    const other = await h.host.store.organisations.insert({
      id: 'org-demo-platform-2', name: 'Demo Platform Two', type: 'platform', slug: 'demo-platform-two', tradeLicenceNumber: null, licensingAuthority: null,
      jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null,
    })
    expect(await code(() => requestEmergencyAccess(admin, { orgId: other.id, reason: REASON, hours: 1 }))).toBe('not_found')
    expect(await code(() => emergencyAccessForPlatform(h.as('owner')))).toBe('not_permitted')
    expect((await emergencyAccessForPlatform(admin)).organisations.some((org) => org.id.startsWith('org-demo-platform'))).toBe(false)
  })

  it('the reader holds no write path, even to the access log or the grants', async () => {
    await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    const reader = admin.emergencyReader!(REALTY) as Store
    await expect(reader.accessLog.append(REALTY, { fileId: null, emergencyAccessId: 'x', subjectType: 'report', subjectId: null, viewerUserId: ADMIN.userId, viewerOrgId: PLATFORM, at: h.now.toISOString() })).rejects.toThrow()
    await expect(reader.emergencyAccess.append(REALTY, { platformUserId: ADMIN.userId, reason: REASON, grantedAt: '', expiresAt: h.now.toISOString() })).rejects.toThrow()
    await expect(reader.organisations.update(REALTY, { name: 'Demo changed' })).rejects.toThrow()
  })

  it('the record shows the newest events only, with the total, so the page stays readable at any size of record', async () => {
    const { grantId } = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    const record = await emergencyRecordForPlatform(admin, { grantId })
    const all = await h.host.store.events.list({ userId: 'user-demo-officer', orgId: REALTY, role: 'officer', orgType: 'brokerage' }, REALTY)
    expect(all.length).toBeGreaterThan(EMERGENCY_RECORD_EVENTS)
    expect(record.eventsTotal).toBe(all.length)
    expect(record.events).toHaveLength(EMERGENCY_RECORD_EVENTS)
    const newest = [...all].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))[0]!
    expect(record.events[0]).toMatchObject({ kind: newest.kind, at: newest.at })
  })
})
