/**
 * Simulator parity (parity pass, 11 December 2026). The local identity
 * simulator applies the same pre-check as the Sumsub gateway before a check
 * starts (core identityStartPrecheck): a company Sumsub would refuse, for
 * want of the `fixedInfo.companyInfo` that
 * https://docs.sumsub.com/reference/create-applicant asks a company applicant
 * for (`companyName` and an ISO 3166-1 alpha-3 `country`), is refused in local
 * mode too, for the same reason, and nothing is recorded but the reason.
 * Before this pass a company with no country verified locally and would have
 * been refused in production.
 */
import { createSlidingWindowRateLimiter, type EventRecord } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { createSimulatorIdentityGateway } from './gateways/identity-simulator'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, startFakeSumsub, type FakeSumsub } from './gateways/testing/sumsub-fake'
import { ProviderInputRefusedError, type StartCheckInput } from './gateways/types'
import { DEMO_ORGS } from './personas'
import { addParty, createDeal, giveLinkConsent, issuePartyLink, LINK_CONSENT_VERSION, openPartyLink, runIdentityCheck, UseCaseError, type Ctx } from './usecases'
import { companyDetailsMissingForLink } from './company-details-place'

const REALTY = DEMO_ORGS.realty.id
const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as unknown as NodeJS.ProcessEnv

let fake: FakeSumsub

beforeEach(async () => {
  fake = await startFakeSumsub()
})

afterEach(async () => {
  await fake.close()
})

const base = (overrides: Partial<StartCheckInput>): StartCheckInput => ({
  partyId: 'DEMO-PARTY-PARITY',
  partyKind: 'company',
  riskTier: 'standard',
  lang: 'en',
  existingReference: null,
  returnUrl: null,
  displayName: 'Demo Parity Holdings LLC',
  residenceCountry: 'AE',
  ...overrides,
})

/** `started`, or the refusal's reason, or `error` for anything else. */
async function outcome(start: () => Promise<unknown>): Promise<string> {
  try {
    await start()
    return 'started'
  } catch (error) {
    return error instanceof ProviderInputRefusedError ? error.reason : 'error'
  }
}

describe('the simulator refuses what the Sumsub gateway refuses', () => {
  const cases: Array<[string, Partial<StartCheckInput>, string]> = [
    ['a company with a country', {}, 'started'],
    ['a company with no country', { residenceCountry: null }, 'no_country'],
    ['a company with a blank country', { residenceCountry: '' }, 'no_country'],
    ['a company with a code ISO 3166-1 does not assign', { residenceCountry: 'XK' }, 'unknown_country'],
    ['a company with no name', { displayName: ' ' }, 'no_name'],
    ['a person with no country', { partyKind: 'individual', residenceCountry: null }, 'started'],
  ]
  for (const [label, overrides, expected] of cases) {
    it(label, async () => {
      const input = base(overrides)
      const simulator = createSimulatorIdentityGateway()
      const sumsub = createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch })
      expect(await outcome(() => simulator.startCheck(input))).toBe(expected)
      expect(await outcome(() => sumsub.startCheck(input))).toBe(expected)
    })
  }

  it('a company that already has an applicant is not checked again, in either', async () => {
    const input = base({ residenceCountry: null, existingReference: 'DEMO-SIM-EXISTING' })
    expect(await outcome(() => createSimulatorIdentityGateway().startCheck(input))).toBe('started')
    /* The Sumsub gateway creates no applicant for it: only the WebSDK link is asked for. */
    expect(await outcome(() => createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch }).startCheck(input))).toBe('started')
    expect(fake.requests.filter((request) => request.path.startsWith('/resources/applicants?'))).toHaveLength(0)
  })
})

describe('in local mode, a company with no country is refused on its link', () => {
  let h: Harness
  beforeEach(async () => {
    h = await seededHarness()
  })

  async function open(token: string): Promise<Ctx> {
    const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
    const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
    if (!opened.ok) throw new Error(opened.reason)
    return h.viaLink(opened.actor)
  }

  it('the harness runs the simulator, and it refuses as production would: no check row, the reason on the record', async () => {
    expect(h.gateways.identity.simulated).toBe(true)
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Parity Court', unit: '4', tenure: 'freehold', priceAed: 2_000_000 })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Parity Holdings LLC', residenceCountry: null, nationalityCountry: null })
    const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
    await giveLinkConsent(await open(token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
    const refused = await runIdentityCheck(await open(token)).catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(UseCaseError)
    expect((refused as UseCaseError).message).toBe(companyDetailsMissingForLink())
    const officer = h.as('officer')
    expect(await officer.store.verifications.list(REALTY, { partyId: party.id })).toHaveLength(0)
    const events = (await officer.store.events.list(officer.caller as never, REALTY, { subjectId: party.id })) as EventRecord[]
    const notStarted = events.filter((event) => event.kind === 'verification.not_started')
    expect(notStarted).toHaveLength(1)
    expect(notStarted[0]?.summary).toMatch(/no country on record/)
  })
})
