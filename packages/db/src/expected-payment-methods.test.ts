/**
 * The payment methods an agent expects are the baseline the real estate
 * pack's payment monitoring rule compares against (RE-076, with RE-031;
 * 20261210261600_expected_payment_methods.sql). They are written once, when
 * the deal is started. Nobody bound to the database can rewrite them later, so
 * an agent cannot add a method after a payment used it and make the change
 * from the original structure disappear from the officer's screen. On PGlite
 * with every migration applied.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Caller, Store } from '@identlayer/core'
import { agent, DEAL, officer, ORG, owner, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { createTestDatabase, type TestDatabase } from './testing/pglite'

describe('expected payment methods', () => {
  let db: TestDatabase
  let service: Store
  const bound = (caller: Caller) => createPostgresStore(db.client, { identity: { kind: 'user', userId: caller.userId, aal: 'aal2' }, callerAal: () => 'aal2' })

  beforeEach(async () => {
    db = await createTestDatabase()
    service = createPostgresStore(db.client)
    await seedContractFixture({
      store: service,
      async addUsers(ids) {
        for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
      },
      close: async () => undefined,
    })
  })

  afterEach(async () => {
    await db.close()
  })

  it('are written when the deal is started', async () => {
    const deal = await bound(agent).deals.insert(ORG, {
      sector: 'ae.real_estate',
      type: 'sale',
      emirate: 'Dubai',
      community: 'Demo Expected Court',
      unit: '4',
      permitOrTitleReference: null,
      tenure: 'freehold',
      priceAed: 1_000_000,
      expectedPaymentMethods: ['bank_transfer'],
      status: 'open',
      agentUserId: agent.userId,
    })
    expect((await service.deals.get(ORG, deal.id))?.expectedPaymentMethods).toEqual(['bank_transfer'])
  })

  it('cannot be rewritten afterwards by the agent, the officer or the owner', async () => {
    const before = (await service.deals.get(ORG, DEAL))?.expectedPaymentMethods ?? []
    for (const caller of [agent, officer, owner]) {
      await expect(bound(caller).deals.update(ORG, DEAL, { expectedPaymentMethods: ['bank_transfer', 'cash'] }), caller.role).rejects.toThrow()
    }
    expect((await service.deals.get(ORG, DEAL))?.expectedPaymentMethods ?? []).toEqual(before)
    /* The deal's other facts still change as before. */
    expect((await bound(agent).deals.update(ORG, DEAL, { unit: '12' })).unit).toBe('12')
  })

  it('cannot be rewritten by the server either, as the local store refuses it (team polish pass)', async () => {
    const before = (await service.deals.get(ORG, DEAL))?.expectedPaymentMethods ?? []
    await expect(service.deals.update(ORG, DEAL, { expectedPaymentMethods: [...before, 'virtual_asset'] })).rejects.toThrow(/written once/)
    expect((await service.deals.get(ORG, DEAL))?.expectedPaymentMethods ?? []).toEqual(before)
    expect((await service.deals.update(ORG, DEAL, { unit: '14' })).unit).toBe('14')
  })
})
