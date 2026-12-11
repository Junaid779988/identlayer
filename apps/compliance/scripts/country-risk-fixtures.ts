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
import { addParty, assessPartyRisk, assignDeskOfficer, createDeal, openEngagement, openSupplierFile, recordDealerSale, saveBusinessRiskDraft, type Ctx } from '../src/server/usecases'
import { BRA_DIMENSION_IDS, emptyBra, programmeRow } from '@identlayer/core'

export interface CountryRiskFixtures {
  dealId: string
  partyId: string
  /** Country limits pass: a buyer whose rating was stored before the country list was read (no list on the row). */
  staleId: string
  /** Country limits review: a dealer customer and a provider client whose ratings were stored before the list was read. */
  dealerStaleId: string
  providerStaleEngagementId: string
  /** Ratings pass: the provider client behind that engagement, for the desk's shared party page. */
  providerStaleClientId: string
  providerOrgName: string
  /** Ratings pass: a gold supplier whose rating was stored before the list was read. */
  supplierStaleId: string
  /** Stale pass: the dealer client the desk's managed officer is also named for, by name as /desk/queue shows it. */
  dealerOrgName: string
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The country risk fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const as = (id: 'agent' | 'officer' | 'dealer-sales' | 'dealer-officer' | 'csp-staff' | 'csp-officer' | 'platform-admin'): Ctx => {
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
  /*
   * Ratings pass: a gold supplier whose rating was stored before the list was
   * read (the supplier list and file say it needs a new assessment); the
   * desk's managed officer named for the provider, as on /admin/desks, so the
   * desk's queue and shared party page carry the provider client's stale
   * rating; and a business risk sign-off as one stored before the sign-off
   * recorded the list (no country_list), appended as the officer.
   */
  const { supplierId } = await openSupplierFile(dealerOfficer, { kind: 'company', displayName: 'Demo Refinery Earlier Rating', country: 'AE' })
  await dealerOfficer.store.riskAssessments.append(dealerOfficer.orgId, { subjectType: 'party', subjectId: supplierId, score: 20, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo' })
  await assignDeskOfficer(as('platform-admin'), { managedOrgId: DEMO_ORGS.desk.id, clientOrgId: DEMO_ORGS.csp.id, userId: 'user-demo-managed-officer', assignment: 'named', reason: 'Demo: ratings browser test' })
  /* Stale pass: the same desk officer named for the dealer too, so /desk/queue lists both clients' stale ratings and the desk works the dealer customer's. */
  await assignDeskOfficer(as('platform-admin'), { managedOrgId: DEMO_ORGS.desk.id, clientOrgId: DEMO_ORGS.dealer.id, userId: 'user-demo-managed-officer', assignment: 'named', reason: 'Demo: stale ratings desk browser test' })
  const content = emptyBra()
  content.methodology = 'Demo method: each factor is rated for likelihood and impact on three levels by the officer.'
  content.appetite = 'medium'
  content.nationalAssessment = 'Demo note: the sector guidance rates real estate inherent risk as high.'
  for (const id of BRA_DIMENSION_IDS) {
    content.dimensions[id] = { likelihood: 'medium', impact: 'high', evidence: '', controls: 'Demo control: every party is identified, screened and reviewed by the officer.', controlStrength: 'strong', residual: 'medium', rationale: '' }
  }
  content.overall = 'medium'
  const draft = await saveBusinessRiskDraft(officer, { content, basedOnRevisionId: null })
  await officer.store.riskAssessments.append(
    officer.orgId,
    programmeRow({ type: 'bra.signoff', revisionId: draft.revisionId, version: draft.version, reviewDue: '2027-12-09', seniorManagement: null, signedBy: 'user-demo-officer', overall: 'medium', at: new Date().toISOString() }, 'demo'),
  )
  const fixtures: CountryRiskFixtures = {
    dealId: deal.id,
    partyId: party.id,
    staleId: stale.id,
    dealerStaleId: sale.customerId,
    providerStaleEngagementId: engagement.engagementId,
    providerStaleClientId: engagement.clientPartyId,
    providerOrgName: DEMO_ORGS.csp.name,
    supplierStaleId: supplierId,
    dealerOrgName: DEMO_ORGS.dealer.name,
  }
  fs.writeFileSync(path.join(dir, 'country-risk-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Country risk fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
