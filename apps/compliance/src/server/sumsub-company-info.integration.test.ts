/**
 * Company applicants carry `fixedInfo.companyInfo` (sumsub pass, 11 December
 * 2026). https://docs.sumsub.com/reference/create-applicant: "When creating
 * a company applicant, make sure to provide a `fixedInfo.companyInfo` object
 * within the request", with `companyName` and `country` (ISO 3166-1 alpha-3)
 * required. Our record has no country of registration, so the residence
 * country stands in (open question 377). A company whose country cannot be
 * sent is refused before anything reaches Sumsub, and the reason is on its
 * record for the officer. Run on the local store against the fake Sumsub at
 * the HTTP boundary (gateways/testing/sumsub-fake.ts), which refuses a
 * company applicant without it.
 */
import { createSlidingWindowRateLimiter, type EventRecord } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, startFakeSumsub, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { DEMO_ORGS } from './personas'
import { addParty, createDeal, giveLinkConsent, issuePartyLink, LINK_CONSENT_VERSION, openPartyLink, providerViewForOfficer, runIdentityCheck, startVerification, UseCaseError, type Ctx } from './usecases'
import { companyDetailsMissingForLink, companyDetailsMissingForStaff } from './company-details-place'

const REALTY = DEMO_ORGS.realty.id
const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as unknown as NodeJS.ProcessEnv

let h: Harness
let fake: FakeSumsub

beforeEach(async () => {
  h = await seededHarness()
  fake = await startFakeSumsub()
  ;(h.gateways as unknown as { identity: IdentityGateway }).identity = createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch })
})

afterEach(async () => {
  await fake.close()
})

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

async function partyEvents(partyId: string): Promise<EventRecord[]> {
  const ctx = h.as('officer')
  return (await ctx.store.events.list(ctx.caller as never, REALTY, { subjectId: partyId })) as EventRecord[]
}

async function companyOnLink(displayName: string, residenceCountry: string | null) {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Company Info Court', unit: '7', tenure: 'freehold', priceAed: 2_000_000 })
  const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName, residenceCountry, nationalityCountry: null })
  const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  return { party, token }
}

const applicantCreates = () => fake.requests.filter((request) => request.method === 'POST' && request.path.startsWith('/resources/applicants?'))

describe('company applicant info', () => {
  it('sends the company name and its residence country as alpha-3, and Sumsub accepts it', async () => {
    const { party, token } = await companyOnLink('Demo Holdings LLC', 'AE')
    const started = await runIdentityCheck(await open(token))
    expect(started.hostedUrl).toMatch(/^https:\/\/in\.sumsub\.com\//)
    const body = JSON.parse(applicantCreates()[0]?.body ?? '{}') as Record<string, unknown>
    expect(body).toEqual({ externalUserId: party.id, type: 'company', lang: 'en', fixedInfo: { companyInfo: { companyName: 'Demo Holdings LLC', country: 'ARE' } } })
    expect((await partyEvents(party.id)).map((event) => event.kind)).toContain('verification.started')
  })

  for (const [label, country, reason] of [
    ['no country on record', null, 'no_country'],
    ['a code ISO 3166-1 does not assign', 'XK', 'unknown_country'],
  ] as const) {
    it(`refuses to start for ${label}: nothing is sent, the link holder is told plainly, the officer reads why`, async () => {
      const { party, token } = await companyOnLink('Demo Kosovo Trading LLC', country)
      const refused = await runIdentityCheck(await open(token)).catch((error: unknown) => error)
      expect(refused).toBeInstanceOf(UseCaseError)
      expect((refused as UseCaseError).code).toBe('blocked')
      expect((refused as UseCaseError).message).toBe(companyDetailsMissingForLink())
      expect(fake.requests).toHaveLength(0)
      expect(await h.as('officer').store.verifications.list(REALTY, { partyId: party.id })).toHaveLength(0)

      const notStarted = (await partyEvents(party.id)).filter((event) => event.kind === 'verification.not_started')
      expect(notStarted).toHaveLength(1)
      expect(notStarted[0]?.officerOnly).toBe(false)
      expect(notStarted[0]?.summary).toMatch(reason === 'no_country' ? /no country on record/ : /not an ISO 3166-1 country code/)

      const view = await providerViewForOfficer(h.as('officer'), { partyId: party.id })
      expect(view.timeline.map((entry) => entry.kind)).toContain('verification.not_started')

      /* Started by staff, the answer points to the record. */
      const staff = await startVerification(h.as('officer'), { partyId: party.id }).catch((error: unknown) => error)
      expect((staff as UseCaseError).message).toBe(companyDetailsMissingForStaff('workspace'))
      expect(fake.requests).toHaveLength(0)
    })
  }

  it('a person needs no country: no companyInfo is sent', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Company Info Court', unit: '8', tenure: 'freehold', priceAed: 2_000_000 })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Person Without Country', residenceCountry: null, nationalityCountry: null })
    await startVerification(h.as('officer'), { partyId: party.id })
    expect(JSON.parse(applicantCreates()[0]?.body ?? '{}')).not.toHaveProperty('fixedInfo')
  })
})
