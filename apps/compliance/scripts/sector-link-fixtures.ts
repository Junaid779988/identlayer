/**
 * Adds what e2e/sector-words.spec.ts and e2e/card-nesting.spec.ts need to a
 * freshly seeded local store (sector pass, 11 December 2026):
 *
 *  - a dealer customer (a person and a company) on a new Demo Gold and Gems
 *    sale, each with an open link, one per screenshot width;
 *  - a corporate services client and an accounting client, each on a new
 *    engagement, each with an open link;
 *  - the desk's managed officer (Fatima Demo) assigned to the dealer, the
 *    corporate services provider and the audit firm as an assisting officer,
 *    so the desk home shows a card for each sector.
 *
 * Goes through the use-cases as each organisation's own staff, like the seed
 * does; the desk assignments are written straight to the store, as
 * scripts/doors-fixtures.ts does. Writes `sector-link-fixtures.json` to the
 * data directory. Local mode only. Everything it creates is fake. Kept out of
 * the seed so the demo's counts do not move.
 */
import fs from 'node:fs'
import path from 'node:path'
import { getSectorPack } from '@identlayer/core'
import { buildUserCtx } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS, PERSONAS, type PersonaId } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { issuePartyLink, openEngagement, recordDealerSale, type Ctx } from '../src/server/usecases'

type Party = { partyId: string; name: string; token: string }
export interface SectorLinkFixtures {
  dealer: Record<'person390' | 'person1440' | 'company', Party>
  csp: Party
  auditors: Party
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The sector link fixtures only exist in local mode.')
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

  const sale = async (name: string, kind: 'individual' | 'company'): Promise<Party> => {
    const recorded = await recordDealerSale(as('dealer-sales'), {
      newCustomer: { kind, displayName: name, residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Demo gold bangles, 21 carat',
      amountAed: 18_500,
      method: 'bank_transfer',
    })
    const link = await issuePartyLink(as('dealer-sales'), { partyId: recorded.customerId, dealId: recorded.saleId })
    return { partyId: recorded.customerId, name, token: link.token }
  }

  const engagement = async (staff: 'csp-staff' | 'auditors-staff', pack: 'ae.csp' | 'ae.auditors', title: string, name: string): Promise<Party> => {
    const serviceId = getSectorPack(pack).scope[0]?.activities[0]?.id
    if (serviceId === undefined) throw new Error(`No covered service in ${pack}`)
    const opened = await openEngagement(as(staff), { serviceId, title, client: { kind: 'individual', displayName: name, residenceCountry: 'AE', nationalityCountry: 'AE' } })
    const link = await issuePartyLink(as(staff), { partyId: opened.clientPartyId, dealId: opened.engagementId })
    return { partyId: opened.clientPartyId, name, token: link.token }
  }

  const fixtures: SectorLinkFixtures = {
    dealer: {
      person390: await sale('Demo Customer Noura', 'individual'),
      person1440: await sale('Demo Customer Noura', 'individual'),
      company: await sale('Demo Bullion Trading', 'company'),
    },
    csp: await engagement('csp-staff', 'ae.csp', 'Demo company formation', 'Demo Client Idris'),
    auditors: await engagement('auditors-staff', 'ae.auditors', 'Demo funds management', 'Demo Client Salma'),
  }

  for (const org of [DEMO_ORGS.dealer, DEMO_ORGS.csp, DEMO_ORGS.auditors]) {
    const existing = await host.store.managedAssignments.list(DEMO_ORGS.desk.id, { clientOrgId: org.id })
    if (existing.length === 0) await host.store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: org.id, userId: 'user-demo-managed-officer', namedAsOfficer: false })
  }

  fs.writeFileSync(path.join(dir, 'sector-link-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Sector link fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
