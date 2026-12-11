/**
 * Adds what e2e/sector-time.spec.ts needs to a freshly seeded local store
 * (payloads pass, 11 December 2026): one overseas individual, with an open
 * link that has not been opened, for each sector other than real estate:
 *
 *  - a dealer's customer on a new Demo Gold and Gems sale;
 *  - a corporate services client on a new Demo Corporate Services engagement;
 *  - an accounting client on a new Demo Audit and Accounting engagement.
 *
 * Each lives in the United Kingdom and is a national of India, like the
 * buyer of scripts/buyer-time-fixtures.ts. Goes through the use-cases as each
 * organisation's own staff, as scripts/sector-link-fixtures.ts does, and
 * writes `sector-time-fixtures.json` to the data directory. Local mode only.
 * Everything it creates is fake. Kept out of the seed so the demo's counts do
 * not move.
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

type Party = { partyId: string; name: string; token: string; organisation: string }
export interface SectorTimeFixtures {
  dealer: Party
  csp: Party
  auditors: Party
}

const OVERSEAS = { residenceCountry: 'GB', nationalityCountry: 'IN' } as const

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The sector time fixtures only exist in local mode.')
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

  const name = 'Demo Customer Mehta'
  const recorded = await recordDealerSale(as('dealer-sales'), {
    newCustomer: { kind: 'individual', displayName: name, ...OVERSEAS },
    goods: 'Demo gold bar, 100 grams',
    amountAed: 32_000,
    method: 'bank_transfer',
  })
  const dealerLink = await issuePartyLink(as('dealer-sales'), { partyId: recorded.customerId, dealId: recorded.saleId })

  const engagement = async (staff: 'csp-staff' | 'auditors-staff', pack: 'ae.csp' | 'ae.auditors', title: string, client: string, organisation: string): Promise<Party> => {
    const serviceId = getSectorPack(pack).scope[0]?.activities[0]?.id
    if (serviceId === undefined) throw new Error(`No covered service in ${pack}`)
    const opened = await openEngagement(as(staff), { serviceId, title, client: { kind: 'individual', displayName: client, ...OVERSEAS } })
    const link = await issuePartyLink(as(staff), { partyId: opened.clientPartyId, dealId: opened.engagementId })
    return { partyId: opened.clientPartyId, name: client, token: link.token, organisation }
  }

  const fixtures: SectorTimeFixtures = {
    dealer: { partyId: recorded.customerId, name, token: dealerLink.token, organisation: DEMO_ORGS.dealer.name },
    csp: await engagement('csp-staff', 'ae.csp', 'Demo company formation', 'Demo Client Rao', DEMO_ORGS.csp.name),
    auditors: await engagement('auditors-staff', 'ae.auditors', 'Demo funds management', 'Demo Client Iyer', DEMO_ORGS.auditors.name),
  }
  fs.writeFileSync(path.join(dir, 'sector-time-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Sector time fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
