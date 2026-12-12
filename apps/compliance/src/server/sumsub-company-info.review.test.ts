/**
 * Review of the sumsub pass (11 December 2026). A company whose details
 * Sumsub cannot be sent (https://docs.sumsub.com/reference/create-applicant:
 * "When creating a company applicant, make sure to provide a
 * `fixedInfo.companyInfo` object within the request", `country` an ISO
 * 3166-1 alpha-3 code; open question 377) must not lose our own screening:
 * on the provider staff's "Run checks", screening is ours and needs no
 * country, so it still runs. The answer to staff is the same whatever
 * screening finds (no tipping off).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, startFakeSumsub, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { DEMO_ORGS } from './personas'
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { linkRefusalText } from '../components/link/link-refusal'
import { toActionResult } from './action-result'
import { addParty, checkEngagementParty, createDeal, engagementForOfficer, giveLinkConsent, issuePartyLink, LINK_CONSENT_VERSION, openEngagement, openPartyLink, runIdentityCheck, UseCaseError, type Ctx } from './usecases'
import { companyDetailsMissingForLink, companyDetailsMissingForStaff } from './company-details-place'
import link from '../messages/en/link.json'

const CSP = DEMO_ORGS.csp.id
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

describe('a company Sumsub cannot be sent, on the provider staff page', () => {
  for (const outcome of ['clear', 'partial_match'] as const) {
    it(`still runs our own screening, and answers staff the same (${outcome})`, async () => {
      const opened = await openEngagement(h.as('csp-staff'), {
        serviceId: 'nominee_shareholder',
        title: 'Demo engagement for a review',
        reference: 'DEMO-ENG-9377',
        client: { kind: 'company', displayName: 'Demo Kosovo Holdings Ltd', residenceCountry: 'XK', nationalityCountry: null },
      })
      if (outcome === 'partial_match') h.gateways.outcomes.set(opened.clientPartyId, 'partial_match')
      const refused = await checkEngagementParty(h.as('csp-staff'), { engagementId: opened.engagementId, partyId: opened.clientPartyId }).catch((error: unknown) => error)
      expect(refused).toBeInstanceOf(UseCaseError)
      expect((refused as UseCaseError).code).toBe('blocked')
      expect((refused as UseCaseError).message).toBe(companyDetailsMissingForStaff('provider'))
      expect(fake.requests).toHaveLength(0)
      const screenings = await h.as('csp-officer').store.screenings.list(CSP, { partyId: opened.clientPartyId })
      expect(screenings.length).toBeGreaterThan(0)
    })
  }
})

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

async function openXk() {
  return openEngagement(h.as('csp-staff'), {
    serviceId: 'nominee_shareholder',
    title: 'Demo engagement for a review',
    reference: 'DEMO-ENG-9378',
    client: { kind: 'company', displayName: 'Demo Kosovo Holdings Ltd', residenceCountry: 'XK', nationalityCountry: null },
  })
}

describe('the refusal reaches each reader in words that fit it', () => {
  it('the link holder is told the check cannot start yet, not "too many tries"', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '9', tenure: 'freehold', priceAed: 2_000_000 })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Kosovo Buyer LLC', residenceCountry: 'XK', nationalityCountry: null })
    const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
    await giveLinkConsent(await open(token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
    const ctx = await open(token)
    const result = await toActionResult(() => runIdentityCheck(ctx))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.reason).toBe('identity_not_started')
    expect(result.details).toEqual([])
    const shown = linkRefusalText(result, link.errors)
    expect(shown.text).toBe(companyDetailsMissingForLink())
    expect(shown.text).not.toBe(link.errors.rateLimited)
  })

  it('provider staff get a reason the "Run checks" form can word', async () => {
    const opened = await openXk()
    const result = await toActionResult(() => checkEngagementParty(h.as('csp-staff'), { engagementId: opened.engagementId, partyId: opened.clientPartyId }))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result).toMatchObject({ code: 'blocked', reason: 'identity_not_started', details: [] })
  })

  it("the provider's officer reads why on the engagement file", async () => {
    const opened = await openXk()
    await checkEngagementParty(h.as('csp-staff'), { engagementId: opened.engagementId, partyId: opened.clientPartyId }).catch(() => null)
    const view = await engagementForOfficer(h.as('csp-officer'), { engagementId: opened.engagementId })
    expect(JSON.stringify(view)).toContain('Identity check not started')
  })
})

describe('the "Run checks" form words the refusal', () => {
  it('passes a line for identity_not_started, written in both provider sectors', async () => {
    const { readFileSync } = await import('node:fs')
    const { fileURLToPath } = await import('node:url')
    const page = readFileSync(fileURLToPath(new URL('../app/provider/(staff)/engagements/[id]/page.tsx', import.meta.url)), 'utf8')
    const button = page.slice(page.indexOf('function CheckButton'), page.indexOf('function CheckButton') + 1200)
    expect(button).toMatch(/reasons=\{\{\s*identity_not_started: t\('detail\.identityNotStarted'\)\s*\}\}/)
    for (const sector of ['csp', 'auditors'] as const) {
      const words = JSON.parse(readFileSync(fileURLToPath(new URL(`../messages/en/${sector}.json`, import.meta.url)), 'utf8')) as { detail: Record<string, string> }
      const line = words.detail['identityNotStarted']
      expect(line, sector).toBeTypeOf('string')
      expect(line).not.toMatch(/\u2014/)
    }
  })
})
