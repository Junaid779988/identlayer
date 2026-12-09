/**
 * Adds what e2e/link.spec.ts needs to a freshly seeded local store: one deal
 * with parties who have not opened their links yet, and one link that has
 * already expired. Run after seed:reset and before the server starts, against
 * the same IDENTLAYER_DATA_DIR. It goes through the use-cases as the demo
 * agent, like the seed does, and writes the tokens to `link-fixtures.json`
 * in the data directory. Local mode only. Everything it creates is fake.
 *
 * It is kept out of the seed itself so the demo's counts, which other tests
 * rely on, do not move.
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
import { addParty, createDeal, issuePartyLink, type Ctx } from '../src/server/usecases'

export interface LinkFixtures {
  dealId: string
  community: string
  parties: Record<'buyer' | 'buyerRetry' | 'buyerKeyboard' | 'company' | 'seller' | 'expired' | 'screens390' | 'screens1440', { partyId: string; name: string; token: string }>
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The link fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const agent = PERSONAS.find((persona) => persona.id === 'agent')
  if (agent === undefined) throw new Error('The demo agent is missing')
  const as = (now: Date): Ctx =>
    buildUserCtx({ store: host.store, gateways, baseUrl: baseUrl(), now, system }, { userId: agent.userId, orgId: agent.orgId, role: agent.role, orgType: DEMO_ORGS.realty.type })

  const now = new Date()
  const community = 'Demo Link Tower'
  const { deal } = await createDeal(as(now), { type: 'sale', emirate: 'Dubai', community, unit: '21', permitOrTitleReference: 'DEMO-TITLE-0021', tenure: 'freehold', priceAed: 1_400_000 })
  const invite = async (side: 'buyer' | 'seller', kind: 'individual' | 'company', name: string, issuedAt: Date = now) => {
    const { party } = await addParty(as(now), { dealId: deal.id, side, kind, displayName: name, residenceCountry: 'AE', nationalityCountry: 'AE' })
    const link = await issuePartyLink(as(issuedAt), { partyId: party.id, dealId: deal.id })
    return { partyId: party.id, name, token: link.token }
  }
  const fixtures: LinkFixtures = {
    dealId: deal.id,
    community,
    parties: {
      buyer: await invite('buyer', 'individual', 'Demo Buyer Amari'),
      buyerRetry: await invite('buyer', 'individual', 'Demo Buyer Rahimi'),
      buyerKeyboard: await invite('buyer', 'individual', 'Demo Buyer Castell'),
      company: await invite('buyer', 'company', 'Demo Orchard Holdings'),
      seller: await invite('seller', 'individual', 'Demo Seller Karimi'),
      /* Walked only by the screenshot test (LINK_SCREENS), one per width. */
      screens390: await invite('buyer', 'company', 'Demo Cedar Holdings'),
      screens1440: await invite('buyer', 'company', 'Demo Cedar Holdings'),
      /* Issued 100 hours ago with the default 72 hour life, so it has run out. */
      expired: await invite('buyer', 'individual', 'Demo Buyer Elapsed', new Date(now.getTime() - 100 * 3_600_000)),
    },
  }
  fs.writeFileSync(path.join(dir, 'link-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log(`Link fixtures written for ${Object.keys(fixtures.parties).length} parties`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
