import { describe, expect, it } from 'vitest'
import { createLocalStore } from './local-store'
import { providerScreeningIsStale, StaleProviderScreeningError } from './store'

const ORG = 'org-demo-order'

describe('provider screening order', () => {
  it('reads a provider answer as stale only when one kept for the same list was read later', () => {
    const kept = [{ providerObservedAt: '2026-12-10T09:00:01.000Z' }, { providerObservedAt: null }, {}]
    expect(providerScreeningIsStale(kept, '2026-12-10T09:00:00.000Z')).toBe(true)
    expect(providerScreeningIsStale(kept, '2026-12-10T09:00:01.000Z')).toBe(false)
    expect(providerScreeningIsStale(kept, '2026-12-10T09:00:02.000Z')).toBe(false)
    expect(providerScreeningIsStale(kept, null)).toBe(false)
    expect(providerScreeningIsStale([], '2026-12-10T09:00:00.000Z')).toBe(false)
    expect(() => providerScreeningIsStale(kept, 'yesterday')).toThrow()
  })

  it('is enforced by the local store on insert, per party and list', async () => {
    const store = await createLocalStore()
    await store.organisations.insert({ id: ORG, type: 'brokerage', name: 'Demo Order Realty', slug: 'demo-order', tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
    const row = (partyId: string, listId: string, at: string | null) => ({ partyId, listId, listVersionHash: 'a'.repeat(64), result: 'clear', matches: [], providerObservedAt: at })
    await store.screenings.insert(ORG, row('party-demo-1', 'provider:sumsub', '2026-12-10T09:00:01.000Z'))
    await expect(store.screenings.insert(ORG, row('party-demo-1', 'provider:sumsub', '2026-12-10T09:00:00.000Z'))).rejects.toBeInstanceOf(StaleProviderScreeningError)
    await expect(store.screenings.insert(ORG, row('party-demo-2', 'provider:sumsub', '2026-12-10T09:00:00.000Z'))).resolves.toBeDefined()
    await expect(store.screenings.insert(ORG, row('party-demo-1', 'ae.uae_local_terrorist_list', '2026-12-10T09:00:00.000Z'))).resolves.toBeDefined()
    await expect(store.screenings.insert(ORG, row('party-demo-1', 'provider:sumsub', null))).resolves.toBeDefined()
    expect(await store.screenings.list(ORG, { partyId: 'party-demo-1', listId: 'provider:sumsub' })).toHaveLength(2)
  })
})
