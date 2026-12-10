/**
 * The owner link demo seed (robustness pass, 10 December 2026): a company
 * buyer whose owner has not sent their steps, so the officer's deal page
 * offers that owner a link (e2e/officer-deal.spec.ts).
 */
import { describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../test/harness'
import { buildUserCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import { createLocalHost } from './local-host'
import { DEMO_ORGS } from './personas'
import { seedDemo } from './seed'
import { createSystemPort } from './system'
import { dealForDecision } from './usecases'

describe('the owner link demo seed', () => {
  it('leaves a company buyer with one owner who has only been invited, and is off by default', async () => {
    const host = await createLocalHost()
    const gateways = createMemoryGateways()
    const seed = await seedDemo(host, { clock: TEST_CLOCK, gateways, baseUrl: TEST_BASE_URL, ownerLinkDemo: true })
    if (seed.ownerLink === undefined) throw new Error('The seed should return the owner link demo')
    const officer = buildUserCtx(
      { store: host.store, gateways, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system: createSystemPort(host.store) },
      { userId: 'user-demo-officer', orgId: DEMO_ORGS.realty.id, role: 'officer', orgType: 'brokerage' },
    )
    const view = await dealForDecision(officer, { dealId: seed.ownerLink.dealId })
    const company = view.partyDetail.find((party) => party.partyId === seed.ownerLink?.companyPartyId)
    expect(company?.name).toBe('Demo Lagoon Holdings Ltd')
    expect(company?.owners).toEqual([expect.objectContaining({ partyId: seed.ownerLink.ownerPartyId, name: 'Omar Demo Lagoon', status: 'invited' })])

    const plain = await seedDemo(await createLocalHost(), { clock: TEST_CLOCK, gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL })
    expect(plain.ownerLink).toBeUndefined()
  })
})
