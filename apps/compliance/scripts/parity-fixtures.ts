/**
 * Adds what e2e/parity.spec.ts needs to a freshly seeded local store (parity
 * pass, 11 December 2026): a company buying on a new Demo Realty deal with no
 * country on record, with one link for each screenshot width and one for the
 * walk, and a corporate services company client with no country on record.
 * Local mode refuses to start their identity checks, as production would
 * (core identityStartPrecheck).
 *
 * Goes through the use-cases as each organisation's own people, as
 * scripts/trust-surfaces-fixtures.ts does, and writes `parity-fixtures.json`
 * to the data directory. Local mode only. Everything it creates is fake.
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
import { addParty, createDeal, issuePartyLink, openEngagement, type Ctx } from '../src/server/usecases'

export interface ParityFixtures {
  name: string
  links: Record<'walk' | 'shot390' | 'shot1440', string>
  csp: { engagementId: string; clientPartyId: string; name: string }
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The parity fixtures only exist in local mode.')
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

  const name = 'Demo Countryless Holdings LLC'
  const { deal } = await createDeal(as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Parity Court', unit: '12', tenure: 'freehold', priceAed: 2_300_000 })
  const link = async (): Promise<string> => {
    const { party } = await addParty(as('agent'), { dealId: deal.id, side: 'buyer', kind: 'company', displayName: name, residenceCountry: null, nationalityCountry: null })
    return (await issuePartyLink(as('agent'), { partyId: party.id, dealId: deal.id })).token
  }
  const links = { walk: await link(), shot390: await link(), shot1440: await link() }

  const cspName = 'Demo Countryless Services Ltd'
  const opened = await openEngagement(as('csp-staff'), {
    serviceId: 'nominee_shareholder',
    title: 'Demo engagement without a country',
    reference: 'DEMO-ENG-9394',
    client: { kind: 'company', displayName: cspName, residenceCountry: null, nationalityCountry: null },
  })

  const fixtures: ParityFixtures = { name, links, csp: { engagementId: opened.engagementId, clientPartyId: opened.clientPartyId, name: cspName } }
  fs.writeFileSync(path.join(dir, 'parity-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Parity fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
