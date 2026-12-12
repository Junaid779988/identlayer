/**
 * Adds what e2e/trust-surfaces.spec.ts needs to a freshly seeded local store
 * (trusts on every surface pass, 11 December 2026):
 *
 *  - a real estate trust buying on a new Demo Realty deal, with its trustee
 *    and settlor named by role and no group of beneficiaries yet, for the
 *    console party page's "Record the beneficiaries as a group" form;
 *  - a dealer's trust customer on a new Demo Gold and Gems sale, with a
 *    trustee and the beneficiaries recorded as a group, for the dealer
 *    officer's customer file;
 *  - a corporate services trust client on a new Demo Corporate Services
 *    engagement, with a trustee and a settlor and the beneficiaries recorded
 *    as a group, for the provider officer's file and the staff engagement page;
 *  - a real estate company buying on a new Demo Realty deal with a trust
 *    beneath it, the trust's trustee named and its beneficiaries recorded as
 *    a group, for the console ownership tree (trusts leftovers pass).
 *
 * Goes through the use-cases as each organisation's own people, as
 * scripts/sector-time-fixtures.ts does, and writes
 * `trust-surfaces-fixtures.json` to the data directory. Local mode only.
 * Everything it creates is fake. Kept out of the seed so the demo's counts
 * do not move.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildUserCtx } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { PERSONAS, type PersonaId } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { addEngagementOwner, addOwner, addParty, createDeal, openEngagement, recordBeneficiaryClassAsOfficer, recordDealerSale, type Ctx } from '../src/server/usecases'

export interface TrustSurfacesFixtures {
  realEstate: { partyId: string; name: string }
  dealer: { customerId: string; name: string }
  csp: { engagementId: string; clientPartyId: string; name: string }
  companyWithTrust: { partyId: string; name: string; trustName: string }
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The trust surfaces fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const now = new Date()
  const as = (id: PersonaId): Ctx => {
    const persona = PERSONAS.find((item) => item.id === id)
    if (persona === undefined) throw new Error(`No persona ${id}`)
    return buildUserCtx({ store: host.store, gateways, baseUrl: baseUrl(), now, system }, { userId: persona.userId, orgId: persona.orgId, role: persona.role, orgType: 'brokerage' })
  }

  const trustName = 'Demo Avon Family Trust'
  const { deal } = await createDeal(as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Trust Court', unit: '51', tenure: 'freehold', priceAed: 2_600_000 })
  const { party: trust } = await addParty(as('agent'), { dealId: deal.id, side: 'buyer', kind: 'legal_arrangement', displayName: trustName, residenceCountry: 'GB', nationalityCountry: 'GB' })
  for (const [role, displayName] of [['trustee', 'Demo Trustee Lindqvist'], ['settlor', 'Demo Settlor Moreau']] as const) {
    await addOwner(as('agent'), { parentPartyId: trust.id, dealId: deal.id, kind: 'individual', displayName, role, residenceCountry: 'GB', nationalityCountry: 'GB' })
  }

  const dealerName = 'Demo Tamar Family Trust'
  const sale = await recordDealerSale(as('dealer-sales'), {
    newCustomer: { kind: 'legal_arrangement', displayName: dealerName, residenceCountry: 'GB', nationalityCountry: 'GB' },
    goods: 'Demo gold bar, 100 grams',
    amountAed: 60_000,
    method: 'bank_transfer',
  })
  await addOwner(as('dealer-officer'), { parentPartyId: sale.customerId, dealId: sale.saleId, kind: 'individual', displayName: 'Demo Trustee Okafor', role: 'trustee', residenceCountry: 'GB', nationalityCountry: 'GB' })
  await recordBeneficiaryClassAsOfficer(as('dealer-officer'), { partyId: sale.customerId, beneficiaryClass: 'Demo nieces and nephews of the settlor' })

  const cspName = 'Demo Trent Family Trust'
  const opened = await openEngagement(as('csp-staff'), {
    serviceId: 'trustee',
    title: 'Demo trust administration',
    reference: 'DEMO-ENG-9201',
    client: { kind: 'legal_arrangement', displayName: cspName, residenceCountry: 'GB', nationalityCountry: 'GB' },
  })
  for (const [role, displayName] of [['trustee', 'Demo Trustee Haas'], ['settlor', 'Demo Settlor Brandt']] as const) {
    await addEngagementOwner(as('csp-staff'), { engagementId: opened.engagementId, parentPartyId: opened.clientPartyId, kind: 'individual', displayName, role, ownershipPercent: null })
  }
  await recordBeneficiaryClassAsOfficer(as('csp-officer'), { partyId: opened.clientPartyId, beneficiaryClass: 'Demo grandchildren of the settlor' })

  const companyName = 'Demo Kennet Holdings Limited'
  const heldTrustName = 'Demo Lune Family Trust'
  const { deal: companyDeal } = await createDeal(as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Trust Court', unit: '52', tenure: 'freehold', priceAed: 3_100_000 })
  const { party: company } = await addParty(as('agent'), { dealId: companyDeal.id, side: 'buyer', kind: 'company', displayName: companyName, residenceCountry: 'GB', nationalityCountry: 'GB' })
  const { owner: heldTrust } = await addOwner(as('agent'), { parentPartyId: company.id, dealId: companyDeal.id, kind: 'legal_arrangement', displayName: heldTrustName, ownershipPercent: 60, controlBasis: 'shares', residenceCountry: 'GB', nationalityCountry: 'GB' })
  await addOwner(as('agent'), { parentPartyId: heldTrust.id, dealId: companyDeal.id, kind: 'individual', displayName: 'Demo Trustee Achebe', role: 'trustee', residenceCountry: 'GB', nationalityCountry: 'GB' })
  await recordBeneficiaryClassAsOfficer(as('officer'), { partyId: heldTrust.id, beneficiaryClass: 'Demo grandchildren of the settlor' })

  const fixtures: TrustSurfacesFixtures = {
    realEstate: { partyId: trust.id, name: trustName },
    dealer: { customerId: sale.customerId, name: dealerName },
    csp: { engagementId: opened.engagementId, clientPartyId: opened.clientPartyId, name: cspName },
    companyWithTrust: { partyId: company.id, name: companyName, trustName: heldTrustName },
  }
  fs.writeFileSync(path.join(dir, 'trust-surfaces-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Trust surfaces fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
