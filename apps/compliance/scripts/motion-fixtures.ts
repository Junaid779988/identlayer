/**
 * Adds what e2e/motion.spec.ts needs to a freshly seeded local store: one deal
 * whose buyers have not opened their links, one buyer for the completion
 * check with motion and one with reduced motion (motion pass). Run after
 * seed:reset and before the server starts, against the same
 * IDENTLAYER_DATA_DIR. It goes through the use-cases as the demo agent, like
 * scripts/link-e2e-fixtures.ts, and writes the tokens to
 * `motion-fixtures.json` in the data directory. Local mode only. Everything
 * it creates is fake.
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

export interface MotionFixtures {
  dealId: string
  parties: Record<'animated' | 'reduced', { partyId: string; name: string; token: string }>
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The motion fixtures only exist in local mode.')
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
  const { deal } = await createDeal(as(now), { type: 'sale', emirate: 'Dubai', community: 'Demo Motion Tower', unit: '8', permitOrTitleReference: 'DEMO-TITLE-0808', tenure: 'freehold', priceAed: 1_200_000 })
  const invite = async (name: string) => {
    const { party } = await addParty(as(now), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: name, residenceCountry: 'AE', nationalityCountry: 'AE' })
    const link = await issuePartyLink(as(now), { partyId: party.id, dealId: deal.id })
    return { partyId: party.id, name, token: link.token }
  }
  const fixtures: MotionFixtures = {
    dealId: deal.id,
    parties: { animated: await invite('Demo Buyer Lumen'), reduced: await invite('Demo Buyer Stillwater') },
  }
  fs.writeFileSync(path.join(dir, 'motion-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log(`Motion fixtures written for ${Object.keys(fixtures.parties).length} parties`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
