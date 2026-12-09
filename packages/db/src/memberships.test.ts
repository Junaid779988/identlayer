import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { agent, MANAGED_ORG, managedOfficer, officer, ORG, seedContractFixture } from './contract'
import { membershipsForUser } from './memberships'
import { createPostgresStore } from './postgres-store'
import { createTestDatabase, type TestDatabase } from './testing/pglite'

describe('membershipsForUser', () => {
  let db: TestDatabase
  beforeEach(async () => {
    db = await createTestDatabase()
    await seedContractFixture({
      store: createPostgresStore(db.client),
      async addUsers(ids) {
        for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
      },
      close: async () => undefined,
    })
  })
  afterEach(async () => {
    await db.close()
  })

  it('returns the person own memberships with the organisation name and type', async () => {
    expect(await membershipsForUser(db.client, officer.userId)).toEqual([
      expect.objectContaining({ orgId: ORG, role: 'officer', mfaRequired: true, orgType: 'brokerage', orgName: 'Demo demo-brokerage' }),
    ])
    expect(await membershipsForUser(db.client, managedOfficer.userId)).toEqual([expect.objectContaining({ orgId: MANAGED_ORG, orgType: 'managed_service' })])
    expect(await membershipsForUser(db.client, agent.userId)).toEqual([expect.objectContaining({ role: 'agent', mfaRequired: false })])
  })

  it("carries the organisation's first sector pack, which decides a sector workspace home", async () => {
    await db.superuser(`update public.organisations set sector_pack_ids = array['ae.dpms', 'ae.real_estate'] where id = $1::uuid`, [ORG])
    expect(await membershipsForUser(db.client, officer.userId)).toEqual([expect.objectContaining({ orgId: ORG, sectorPackId: 'ae.dpms' })])
    await db.superuser(`update public.organisations set sector_pack_ids = '{}' where id = $1::uuid`, [ORG])
    expect(await membershipsForUser(db.client, officer.userId)).toEqual([expect.objectContaining({ orgId: ORG, sectorPackId: null })])
  })

  it('returns nothing for someone with no membership, or an id that is not a uuid', async () => {
    expect(await membershipsForUser(db.client, '00000000-0000-4000-8000-000000000000')).toEqual([])
    expect(await membershipsForUser(db.client, 'user-demo-agent')).toEqual([])
  })
})
