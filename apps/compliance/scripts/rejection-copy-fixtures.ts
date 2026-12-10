/**
 * Adds what e2e/rejection-copy.spec.ts needs to a freshly seeded local store
 * (webhook pass): two Demo Realty deals, each with an individual buyer whose
 * identity check Sumsub rejected, through the real path. The buyer's link,
 * consent and check start go through the use cases with the Sumsub gateway
 * pointed at the in-process fake Sumsub (src/server/gateways/testing/sumsub-fake.ts);
 * the fake then rejects the applicant and its signed `applicantReviewed`
 * webhook is handled by handleSumsubWebhook, which fetches the result from the
 * fake's API and maps it as production does (gateways/identity-sumsub.ts).
 *
 *  - "Demo Final Buyer": RED, `reviewRejectType` FINAL, label `FORGERY`.
 *  - "Demo High Risk Buyer": RED, RETRY, label `HIGH_RISK`, which is not
 *    one of the screening labels the app holds for the officer (core
 *    SUMSUB_SCREENING_REJECT_LABELS).
 *
 * Run after seed:reset and before the server starts, against the same
 * IDENTLAYER_DATA_DIR. Writes `rejection-copy-fixtures.json` to the data
 * directory. Local mode only. Everything it creates is fake. Kept out of the
 * seed so the demo's counts, which other tests rely on, do not move.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createMemorySeenStore, createSlidingWindowRateLimiter } from '@identlayer/core'
import { buildLinkCtx, buildSystemCtx, buildUserCtx, type CtxBase } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { createSumsubIdentityGateway } from '../src/server/gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, FAKE_SUMSUB_WEBHOOK_SECRET, signedWebhook, startFakeSumsub, webhookFor, type FakeApplicant } from '../src/server/gateways/testing/sumsub-fake'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS, PERSONAS } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { addParty, createDeal, giveLinkConsent, issuePartyLink, LINK_CONSENT_VERSION, openPartyLink, runIdentityCheck } from '../src/server/usecases'
import { handleSumsubWebhook, SUMSUB_WEBHOOK_ACTOR } from '../src/server/webhooks/sumsub'

export interface RejectionCopyFixtures {
  final: { dealId: string; partyId: string }
  highRisk: { dealId: string; partyId: string }
}

const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as unknown as NodeJS.ProcessEnv

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The rejection copy fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const agentPersona = PERSONAS.find((persona) => persona.id === 'agent')
  if (agentPersona === undefined) throw new Error('The demo agent is missing')
  const fake = await startFakeSumsub()
  try {
    const system = createSystemPort(host.store)
    const base = (): CtxBase => ({ store: host.store, gateways: { ...createLocalGateways(dir), identity: createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch }) }, baseUrl: baseUrl(), now: new Date(), system })
    const agent = buildUserCtx(base(), { userId: agentPersona.userId, orgId: agentPersona.orgId, role: agentPersona.role, orgType: DEMO_ORGS.realty.type })
    const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => Date.now() })
    const open = async (token: string) => {
      const opened = await openPartyLink({ system, now: new Date(), rateLimiter: limiter }, { token, clientKey: 'rejection-copy-fixtures' })
      if (!opened.ok) throw new Error(opened.reason)
      return buildLinkCtx(base(), opened.actor)
    }
    const deps = { secretKey: FAKE_SUMSUB_WEBHOOK_SECRET, seenStore: createMemorySeenStore(), system, contextFor: async (orgId: string) => buildSystemCtx(base(), orgId, SUMSUB_WEBHOOK_ACTOR), refuseTestEvents: false }

    const rejected = async (name: string, rejectType: 'RETRY' | 'FINAL', labels: string[]) => {
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: `Demo ${name} Court`, unit: '5', tenure: 'freehold', priceAed: 1_800_000 })
      const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: `Demo ${name} Buyer`, residenceCountry: 'AE', nationalityCountry: 'AE' })
      const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
      await giveLinkConsent(await open(token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
      await runIdentityCheck(await open(token))
      const applicant = fake.byExternalUserId(party.id) as FakeApplicant
      fake.review(applicant.id, 'RED', rejectType, labels)
      const answer = await handleSumsubWebhook(signedWebhook(webhookFor(applicant, 'applicantReviewed', { reviewResult: { reviewAnswer: 'RED', reviewRejectType: rejectType } })), deps)
      if (answer.body.outcome !== 'applied') throw new Error(`The webhook was not applied: ${answer.body.outcome}`)
      return { dealId: deal.id, partyId: party.id }
    }

    const fixtures: RejectionCopyFixtures = { final: await rejected('Final', 'FINAL', ['FORGERY']), highRisk: await rejected('High Risk', 'RETRY', ['HIGH_RISK']) }
    fs.writeFileSync(path.join(dir, 'rejection-copy-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
    console.log('Rejection copy fixtures written')
  } finally {
    await fake.close()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
