/**
 * Adds what e2e/country-risk.spec.ts needs to a freshly seeded local store
 * (country pass, 11 December 2026): one deal with a buyer who lives in Iran, a
 * country MoET circular MoET/AML/002/2026 lists (CR-035), rated by the demo
 * officer, so the risk meter shows the country reason. Run after seed:reset
 * and before the server starts, against the same IDENTLAYER_DATA_DIR. It goes
 * through the use-cases, like scripts/motion-fixtures.ts (the stale rating
 * excepted, which is appended as the officer the way an old row was), and writes the ids to
 * `country-risk-fixtures.json` in the data directory. Local mode only.
 * Everything it creates is fake.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildUserCtx } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS, PERSONAS } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { addParty, assessPartyRisk, createDeal, openEngagement, recordDealerSale, type Ctx } from '../src/server/usecases'

export interface CountryRiskFixtures {
  dealId: string
  partyId: string
  /** Country limits pass: a buyer whose rating was stored before the country list was read (no list on the row). */
  staleId: string
  /** Country limits review: a dealer customer and a provider client whose ratings were stored before the list was read. */
  dealerStaleId: string
  providerStaleEngagementId: string
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The country risk fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const as = (id: 'agent' | 'officer' | 'dealer-sales' | 'dealer-officer' | 'csp-staff' | 'csp-officer'): Ctx => {
    const persona = PERSONAS.find((item) => item.id === id)
    if (persona === undefined) throw new Error(`The demo ${id} is missing`)
    const org = Object.values(DEMO_ORGS).find((item) => item.id === persona.orgId)
    if (org === undefined) throw new Error(`The demo organisation of ${id} is missing`)
    return buildUserCtx({ store: host.store, gateways, baseUrl: baseUrl(), now: new Date(), system }, { userId: persona.userId, orgId: persona.orgId, role: persona.role, orgType: org.type })
  }

  const { deal } = await createDeal(as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Country Heights', unit: '1207', permitOrTitleReference: 'DEMO-TITLE-1207', tenure: 'freehold', priceAed: 2_400_000 })
  const { party } = await addParty(as('agent'), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Farahani', residenceCountry: 'IR', nationalityCountry: 'AE' })
  await assessPartyRisk(as('officer'), { partyId: party.id, dealId: deal.id, onboardingChannel: 'face_to_face' })
  /*
   * Country limits pass: a rating as one stored before the country list was
   * read, so it records no list (risk_assessments.country_list is null). The
   * app finds it on read; this writes no stamp, exactly as the old rows have none.
   */
  const { party: stale } = await addParty(as('agent'), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Earlier Rating', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const officer = as('officer')
  await officer.store.riskAssessments.append(officer.orgId, { subjectType: 'party', subjectId: stale.id, score: 20, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo' })
  /*
   * Country limits review: the same old row for a dealer customer and for a
   * provider client, so the dealer's "Customers to review" and the provider's
   * engagement list show that the rating needs a new assessment.
   */
  const sale = await recordDealerSale(as('dealer-sales'), {
    newCustomer: { kind: 'individual', displayName: 'Demo Customer Earlier Rating', residenceCountry: 'AE', nationalityCountry: 'AE' },
    goods: 'Gold bar, 50 grams',
    reference: 'DEMO-INV-0901',
    amountAed: 15_000,
    method: 'bank_transfer',
  })
  const dealerOfficer = as('dealer-officer')
  await dealerOfficer.store.riskAssessments.append(dealerOfficer.orgId, { subjectType: 'party', subjectId: sale.customerId, score: 20, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo' })
  const engagement = await openEngagement(as('csp-staff'), {
    serviceId: 'nominee_shareholder',
    title: 'Demo nominee engagement, earlier rating',
    reference: 'DEMO-ENG-0901',
    client: { kind: 'individual', displayName: 'Demo Client Earlier Rating', residenceCountry: 'AE', nationalityCountry: 'AE' },
  })
  const cspOfficer = as('csp-officer')
  await cspOfficer.store.riskAssessments.append(cspOfficer.orgId, { subjectType: 'party', subjectId: engagement.clientPartyId, score: 20, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo' })
  const fixtures: CountryRiskFixtures = { dealId: deal.id, partyId: party.id, staleId: stale.id, dealerStaleId: sale.customerId, providerStaleEngagementId: engagement.engagementId }
  fs.writeFileSync(path.join(dir, 'country-risk-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Country risk fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
