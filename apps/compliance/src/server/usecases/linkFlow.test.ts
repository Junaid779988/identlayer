/**
 * The buyer and seller link flow (M3), use-case by use-case: what a link
 * holder can do, what they get back, and what they can never reach.
 */
import { createSlidingWindowRateLimiter, sha256Hex } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import link from '../../messages/en/link.json'
import { seededHarness, type Harness } from '../../test/harness'
import { identityOutcomeKey } from '../gateways/identity-simulator'
import { DEMO_ORGS } from '../personas'
import {
  addParty,
  checkIdentityResult,
  createDeal,
  declareOwner,
  declareSourceOfFunds,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  linkFlowView,
  openPartyLink,
  runIdentityCheck,
  runScreening,
  submitLinkFlow,
  uploadLinkDocument,
  uploadPartyDocument,
  UseCaseError,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'no error'
}

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

/** A new deal with a person buying, a company buying and a person selling, each with an open link. */
async function deal() {
  const agent = () => h.as('agent')
  const { deal: row } = await createDeal(agent(), { type: 'sale', emirate: 'Dubai', community: 'Demo Link Court', unit: '7', tenure: 'freehold', priceAed: 1_500_000 })
  const invite = async (side: 'buyer' | 'seller', kind: 'individual' | 'company', displayName: string) => {
    const { party } = await addParty(agent(), { dealId: row.id, side, kind, displayName, residenceCountry: 'AE', nationalityCountry: 'AE' })
    const issued = await issuePartyLink(agent(), { partyId: party.id, dealId: row.id })
    return { party, token: issued.token, linkId: issued.linkId }
  }
  return {
    deal: row,
    buyer: await invite('buyer', 'individual', 'Demo Buyer Flow'),
    company: await invite('buyer', 'company', 'Demo Flow Holdings'),
    seller: await invite('seller', 'individual', 'Demo Seller Flow'),
  }
}

const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
const pdf = () => new TextEncoder().encode('%PDF-1.4\n% Demo document. This file is synthetic.\n')
const source = { sourceType: 'savings', amountAed: 400_000, description: 'Demo savings held at a demo bank.' } as const

async function eventKinds(partyId: string): Promise<string[]> {
  const officer = h.as('officer')
  return (await officer.store.events.list(officer.caller as never, REALTY, { subjectId: partyId })).map((event) => event.kind)
}

describe('linkFlowView', () => {
  it('gives a person buying four steps and starts them at consent', async () => {
    const { buyer } = await deal()
    const view = await linkFlowView(await open(buyer.token))
    expect(view).toMatchObject({
      organisation: { name: 'Demo Realty' },
      party: { id: buyer.party.id, kind: 'individual', displayName: 'Demo Buyer Flow' },
      role: 'customer',
      steps: ['consent', 'identity', 'funds', 'review'],
      stepsDone: [],
      next: 'consent',
      canSubmit: false,
      consent: { given: false },
      identity: { state: 'open', simulated: true },
      owners: null,
      funds: { sources: [] },
    })
  })

  it('gives a company the owners step, with the threshold the sector pack states', async () => {
    const { company } = await deal()
    const view = await linkFlowView(await open(company.token))
    expect(view.steps).toEqual(['consent', 'identity', 'owners', 'funds', 'review'])
    expect(view.owners).toMatchObject({ thresholdPercent: 25, managingOfficialAccepted: true, complete: false, needs: [{ kind: 'owners_missing', entityName: 'Demo Flow Holdings' }] })
    expect(view.owners?.entities).toEqual([{ partyId: company.party.id, displayName: 'Demo Flow Holdings', kind: 'company', beneficiaryClass: null, isCustomer: true, listedPercent: 0, owners: [] }])
  })

  it('knows a seller from a buyer', async () => {
    const { seller } = await deal()
    expect(await linkFlowView(await open(seller.token))).toMatchObject({ role: 'seller', steps: ['consent', 'identity', 'funds', 'review'] })
  })

  it('resumes at the first open step, from what is saved', async () => {
    const { buyer } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    expect((await linkFlowView(await open(buyer.token))).next).toBe('identity')
    await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'pass' })
    expect(await linkFlowView(await open(buyer.token))).toMatchObject({ next: 'funds', stepsDone: ['consent', 'identity'], canSubmit: false })
    await declareSourceOfFunds(await open(buyer.token), source)
    expect(await linkFlowView(await open(buyer.token))).toMatchObject({ next: 'review', stepsDone: ['consent', 'identity', 'funds'], canSubmit: true })
  })

  it('resumes the seeded buyer who has agreed and passed identity at the money step', async () => {
    expect(await linkFlowView(await open(h.seed.openLink.token))).toMatchObject({ party: { displayName: 'Demo Buyer Lin' }, next: 'funds', identity: { state: 'passed' } })
  })

  it('is for link holders only', async () => {
    expect(await code(linkFlowView(h.as('agent')))).toBe('not_permitted')
    expect(await code(linkFlowView(h.as('officer')))).toBe('not_permitted')
    expect(await code(linkFlowView(h.asSystem(REALTY)))).toBe('not_permitted')
  })
})

describe('giveLinkConsent', () => {
  it('records the consent with the version of the wording, and moves the party on', async () => {
    const { buyer } = await deal()
    const result = await giveLinkConsent(await open(buyer.token), consent)
    expect(result).toMatchObject({ textVersion: LINK_CONSENT_VERSION, shareWithDeveloper: false })
    expect(result.consentEventId).toMatch(/^[0-9a-f]{64}$/)
    expect((await h.host.store.parties.get(REALTY, buyer.party.id))?.status).toBe('in_progress')
    expect(await eventKinds(buyer.party.id)).toContain('consent.checks')
    expect(await eventKinds(buyer.party.id)).not.toContain('consent.share_with_developer')
  })

  it('records the second consent for a buyer who gives it, and never for a seller', async () => {
    const { buyer, seller } = await deal()
    expect((await giveLinkConsent(await open(buyer.token), { ...consent, shareWithDeveloper: true })).shareWithDeveloper).toBe(true)
    expect(await eventKinds(buyer.party.id)).toContain('consent.share_with_developer')
    expect((await giveLinkConsent(await open(seller.token), { ...consent, shareWithDeveloper: true })).shareWithDeveloper).toBe(false)
    expect(await eventKinds(seller.party.id)).not.toContain('consent.share_with_developer')
  })

  it('refuses wording it does not know, an unticked box, and anyone who is not the link holder', async () => {
    const { buyer } = await deal()
    expect(await code(giveLinkConsent(await open(buyer.token), { textVersion: 'en-2020-01-01', agreed: true }))).toBe('conflict')
    expect(await code(giveLinkConsent(await open(buyer.token), { textVersion: LINK_CONSENT_VERSION, agreed: false as never }))).toBe('invalid_input')
    expect(await code(giveLinkConsent(h.as('agent'), consent))).toBe('not_permitted')
    expect((await h.host.store.parties.get(REALTY, buyer.party.id))?.status).toBe('invited')
  })

  it('pins the wording to its version: change one and the other must change', () => {
    const { version, what, why, who, keep, agree, share } = link.consent
    expect(version).toBe(LINK_CONSENT_VERSION)
    expect(sha256Hex([what, why, who, keep, agree, share].join('\n'))).toBe('fe0535cb806a0790a6f61ec0df105951ac074b0086ac87e57068475e0a72bb46')
  })
})

describe('runIdentityCheck', () => {
  it('passes, asks for another try, or does not pass, as the demo choice says', async () => {
    const { buyer } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    const first = await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'retry' })
    expect(first).toEqual({ state: 'retry', hostedUrl: null, simulated: true })
    expect((await linkFlowView(await open(buyer.token))).next).toBe('identity')
    expect((await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'fail' })).state).toBe('failed')
    /* A final answer does not strand the person: the step counts as finished for them. */
    expect((await linkFlowView(await open(buyer.token))).next).toBe('funds')
    expect((await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'pass' })).state).toBe('passed')
    const kinds = await eventKinds(buyer.party.id)
    expect(kinds.filter((kind) => kind === 'verification.started')).toHaveLength(3)
    expect(kinds.filter((kind) => kind === 'verification.failed')).toHaveLength(2)
    expect(kinds.filter((kind) => kind === 'verification.passed')).toHaveLength(1)
  })

  it('keeps what the provider said about trying again on the verification', async () => {
    const { buyer } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'retry' })
    await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'fail' })
    const rows = await h.host.store.verifications.list(REALTY, { partyId: buyer.party.id })
    expect(rows.map((row) => row.rejectType).sort()).toEqual(['FINAL', 'RETRY'])
  })

  it('does nothing more once the check has passed', async () => {
    const { buyer } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'pass' })
    expect((await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'fail' })).state).toBe('passed')
    expect(await h.host.store.verifications.list(REALTY, { partyId: buyer.party.id })).toHaveLength(1)
  })

  it('leaves the scripted screening outcome of a party alone', async () => {
    const partyId = h.seed.openLink.partyId
    expect(h.gateways.outcomes.get(partyId)).toBe('partial_match')
    const { buyer } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'retry' })
    expect(h.gateways.outcomes.get(buyer.party.id)).toBeUndefined()
    expect(h.gateways.outcomes.get(identityOutcomeKey(buyer.party.id))).toBe('retry')
  })

  it('refuses a chosen outcome when the provider is real, and returns where the real check opens', async () => {
    const { buyer } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    const ctx = await open(buyer.token)
    let answer: 'pending' | 'completed' = 'pending'
    const real: Ctx = {
      ...ctx,
      gateways: {
        ...ctx.gateways,
        identity: {
          provider: 'test-provider',
          simulated: false,
          startCheck: async () => ({ provider: 'test-provider', providerReference: 'DEMO-REF-1', level: 'demo-level', hostedUrl: 'https://provider.example.test/check', label: null }),
          fetchResult: async () => ({ status: answer, reviewAnswer: answer === 'completed' ? 'GREEN' : null, rejectLabels: [], resultHash: sha256Hex(answer), label: null }),
          screen: async () => ({ status: 'not_available', provider: 'test-provider', reason: 'test' }),
        },
      },
    }
    expect(await code(runIdentityCheck(real, { simulatedOutcome: 'pass' }))).toBe('invalid_input')
    expect(await runIdentityCheck(real)).toEqual({ state: 'pending', hostedUrl: 'https://provider.example.test/check', simulated: false })
    expect(await checkIdentityResult(real)).toEqual({ state: 'pending' })
    answer = 'completed'
    expect(await checkIdentityResult(real)).toEqual({ state: 'passed' })
    /* Asking again writes nothing. */
    const before = (await eventKinds(buyer.party.id)).length
    expect(await checkIdentityResult(real)).toEqual({ state: 'passed' })
    expect((await eventKinds(buyer.party.id)).length).toBe(before)
  })

  it('is for link holders only', async () => {
    expect(await code(runIdentityCheck(h.as('agent'), {}))).toBe('not_permitted')
    expect(await code(checkIdentityResult(h.as('officer')))).toBe('not_permitted')
  })
})

describe('declareOwner', () => {
  it('gives a person their own link, shown once, and lists them under the company', async () => {
    const { company } = await deal()
    await giveLinkConsent(await open(company.token), consent)
    const added = await declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'person', displayName: 'Demo Owner One', ownershipPercent: 60, email: 'demo.owner.one@example.test' })
    expect(added.ownerLink).toMatchObject({ emailed: true })
    expect(added.ownerLink?.url).toMatch(/^https:\/\/demo\.identlayer\.test\/l\/[\w-]{43}$/)
    const view = await linkFlowView(await open(company.token))
    expect(view.owners).toMatchObject({ complete: true, needs: [] })
    expect(view.owners?.entities[0]).toMatchObject({ listedPercent: 60, owners: [{ partyId: added.ownerPartyId, displayName: 'Demo Owner One', kind: 'individual', ownershipPercent: 60, basis: 'shares', progress: 'waiting' }] })
    expect(JSON.stringify(view)).not.toContain(added.ownerLink?.url.split('/l/')[1])
    expect((await h.gateways.email.list()).at(-1)).toMatchObject({ to: 'demo.owner.one@example.test', tag: 'party_link' })
    expect(await eventKinds(company.party.id)).toContain('owner.added')
  })

  it('asks for the owners of a company that owns the company, down to people', async () => {
    const { company } = await deal()
    await giveLinkConsent(await open(company.token), consent)
    const parent = await declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'company', displayName: 'Demo Parent Ltd', ownershipPercent: 100 })
    expect(parent.ownerLink).toBeNull()
    const between = await linkFlowView(await open(company.token))
    expect(between.owners).toMatchObject({ complete: false, needs: [{ kind: 'owners_missing', entityId: parent.ownerPartyId, entityName: 'Demo Parent Ltd' }] })
    expect(between.owners?.entities.map((entity) => entity.displayName)).toEqual(['Demo Flow Holdings', 'Demo Parent Ltd'])
    await declareOwner(await open(company.token), { parentPartyId: parent.ownerPartyId, type: 'person', displayName: 'Demo Owner Two', ownershipPercent: 100 })
    expect((await linkFlowView(await open(company.token))).owners?.complete).toBe(true)
  })

  it('asks who runs the company when nobody listed reaches the threshold', async () => {
    const { company } = await deal()
    await giveLinkConsent(await open(company.token), consent)
    for (const name of ['Demo Small One', 'Demo Small Two']) await declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'person', displayName: name, ownershipPercent: 20 })
    expect((await linkFlowView(await open(company.token))).owners?.needs).toMatchObject([{ kind: 'managing_official_missing' }])
    const official = await declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'managing_official', displayName: 'Demo Manager' })
    expect(official.ownerLink).not.toBeNull()
    const view = await linkFlowView(await open(company.token))
    expect(view.owners?.complete).toBe(true)
    expect(view.owners?.entities[0]?.owners.at(-1)).toMatchObject({ displayName: 'Demo Manager', basis: 'managing_official', ownershipPercent: null })
    expect(view.owners?.entities[0]?.listedPercent).toBe(40)
  })

  it('refuses shares that pass 100%, a missing share, and an official for a company further down', async () => {
    const { company } = await deal()
    await giveLinkConsent(await open(company.token), consent)
    const parent = await declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'company', displayName: 'Demo Parent Ltd', ownershipPercent: 70 })
    expect(await code(declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'person', displayName: 'Demo Owner Over', ownershipPercent: 40 }))).toBe('conflict')
    expect(await code(declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'person', displayName: 'Demo Owner None' }))).toBe('invalid_input')
    expect(await code(declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'person', displayName: 'Demo Owner Zero', ownershipPercent: 0 }))).toBe('invalid_input')
    expect(await code(declareOwner(await open(company.token), { parentPartyId: parent.ownerPartyId, type: 'managing_official', displayName: 'Demo Manager' }))).toBe('invalid_input')
    expect((await linkFlowView(await open(company.token))).owners?.entities[0]?.owners).toHaveLength(1)
  })

  it('cannot reach another party: not another company, not a person, not from a person link', async () => {
    const first = await deal()
    const second = await deal()
    await giveLinkConsent(await open(first.company.token), consent)
    await giveLinkConsent(await open(first.buyer.token), consent)
    const owner = { type: 'person', displayName: 'Demo Owner Stray', ownershipPercent: 50 } as const
    expect(await code(declareOwner(await open(first.company.token), { ...owner, parentPartyId: second.company.party.id }))).toBe('not_found')
    /* A person's link has no owners step at all. */
    expect(await code(declareOwner(await open(first.buyer.token), { ...owner, parentPartyId: first.company.party.id }))).toBe('blocked')
    expect(await code(declareOwner(await open(first.buyer.token), { ...owner, parentPartyId: first.buyer.party.id }))).toBe('blocked')
    expect(await code(declareOwner(await open(first.company.token), { ...owner, parentPartyId: h.seed.parties.demoHoldings }))).toBe('not_found')
    expect(await code(declareOwner(h.as('agent'), { ...owner, parentPartyId: first.company.party.id }))).toBe('not_permitted')
    expect(await h.host.store.partyLinks.list(REALTY, { parentPartyId: second.company.party.id })).toEqual([])
  })

  it('gives the owner a short flow of their own: agree, prove who they are, send', async () => {
    const { company } = await deal()
    await giveLinkConsent(await open(company.token), consent)
    const added = await declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'person', displayName: 'Demo Owner One', ownershipPercent: 100 })
    const token = added.ownerLink?.url.split('/l/')[1] ?? ''
    const view = await linkFlowView(await open(token))
    expect(view).toMatchObject({ role: 'owner', steps: ['consent', 'identity', 'review'], owners: null, funds: null, party: { displayName: 'Demo Owner One' } })
    /* The owner is told nothing about the company that named them, or about anyone else. */
    expect(JSON.stringify(view)).not.toMatch(/Demo Flow Holdings|Demo Buyer Flow|Demo Seller Flow/)
    expect(await code(declareSourceOfFunds(await open(token), source))).toBe('blocked')
    await giveLinkConsent(await open(token), consent)
    await runIdentityCheck(await open(token), { simulatedOutcome: 'pass' })
    await submitLinkFlow(await open(token))
    expect((await linkFlowView(await open(company.token))).owners?.entities[0]?.owners[0]?.progress).toBe('sent')
  })
})

describe('declareSourceOfFunds', () => {
  it('records the source, the amount and the documents for the party and deal on the link', async () => {
    const { buyer, deal: row } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    const stored = await uploadPartyDocument(await open(buyer.token), { partyId: buyer.party.id, contentType: 'application/pdf', bytes: pdf() })
    const { sourceOfFundsId } = await declareSourceOfFunds(await open(buyer.token), { ...source, documents: [{ path: stored.path, sha256: stored.sha256 }] })
    expect(await h.host.store.sourceOfFunds.get(REALTY, sourceOfFundsId)).toMatchObject({
      partyId: buyer.party.id,
      dealId: row.id,
      kind: 'funds',
      sourceType: 'savings',
      amountAed: 400_000,
      documentPaths: [stored.path],
      verifiedAt: null,
    })
    expect((await linkFlowView(await open(buyer.token))).funds?.sources).toEqual([{ id: sourceOfFundsId, sourceType: 'savings', amountAed: 400_000, description: source.description, documents: 1 }])
    expect(await eventKinds(buyer.party.id)).toEqual(expect.arrayContaining(['document.uploaded', 'source_of_funds.submitted']))
  })

  it('refuses a bad amount, a missing description, and a document uploaded for someone else', async () => {
    const { buyer, seller } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    expect(await code(declareSourceOfFunds(await open(buyer.token), { ...source, amountAed: 0 }))).toBe('invalid_input')
    expect(await code(declareSourceOfFunds(await open(buyer.token), { ...source, description: ' ' }))).toBe('invalid_input')
    expect(await code(declareSourceOfFunds(await open(buyer.token), { ...source, sourceType: 'lottery' as never }))).toBe('invalid_input')
    const other = await uploadPartyDocument(await open(seller.token), { partyId: seller.party.id, contentType: 'application/pdf', bytes: pdf() })
    expect(await code(declareSourceOfFunds(await open(buyer.token), { ...source, documents: [{ path: other.path, sha256: other.sha256 }] }))).toBe('invalid_input')
    expect(await code(declareSourceOfFunds(h.as('agent'), source))).toBe('not_permitted')
    expect(await h.host.store.sourceOfFunds.list(REALTY, { partyId: buyer.party.id })).toEqual([])
  })
})

describe('submitLinkFlow', () => {
  it('is refused, naming the open step, until every step before the review is done', async () => {
    const { buyer } = await deal()
    const blocked = async () => {
      try {
        await submitLinkFlow(await open(buyer.token))
      } catch (error) {
        return error instanceof UseCaseError ? `${error.code}:${error.details.join(',')}` : 'other'
      }
      return 'no error'
    }
    expect(await blocked()).toBe('blocked:consent')
    await giveLinkConsent(await open(buyer.token), consent)
    expect(await blocked()).toBe('blocked:identity')
    await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'pass' })
    expect(await blocked()).toBe('blocked:funds')
    expect((await h.host.store.links.get(REALTY, buyer.linkId))?.usedAt).toBeNull()
  })

  it('walks a person buying from link to submitted, with every step in the events', async () => {
    const { buyer } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'pass' })
    await declareSourceOfFunds(await open(buyer.token), source)
    expect(await submitLinkFlow(await open(buyer.token))).toEqual({ submitted: true })
    expect((await h.host.store.parties.get(REALTY, buyer.party.id))?.status).toBe('submitted')
    await expect(open(buyer.token)).rejects.toThrow('unavailable')
    expect(await eventKinds(buyer.party.id)).toEqual(['party.added', 'link.issued', 'consent.checks', 'verification.started', 'verification.passed', 'source_of_funds.submitted', 'party.submitted', 'screening.run'])
  })

  it('screens the party it sends, and answers the same whether or not screening finds anything', async () => {
    const { buyer, seller } = await deal()
    h.gateways.outcomes.set(seller.party.id, 'partial_match')
    const answers: unknown[] = []
    for (const party of [buyer, seller]) {
      await giveLinkConsent(await open(party.token), consent)
      await runIdentityCheck(await open(party.token), { simulatedOutcome: 'pass' })
      await declareSourceOfFunds(await open(party.token), source)
      answers.push(await submitLinkFlow(await open(party.token)))
    }
    expect(answers[0]).toEqual(answers[1])
    const officer = h.as('officer')
    const rows = async (partyId: string) => officer.store.screenings.list(REALTY, { partyId })
    expect((await rows(buyer.party.id)).length).toBeGreaterThan(0)
    expect((await rows(buyer.party.id)).every((row) => row.result === 'clear')).toBe(true)
    expect((await rows(seller.party.id)).some((row) => row.result === 'possible_match')).toBe(true)
    /* The match is for the officer only: the agent's view of the events has the run, never the match. */
    expect(await eventKinds(seller.party.id)).toContain('screening.possible_match')
    const agent = h.as('agent')
    const seen = (await agent.store.events.list(agent.caller as never, REALTY, { subjectId: seller.party.id })).map((event) => event.kind)
    expect(seen).toContain('screening.run')
    expect(seen).not.toContain('screening.possible_match')
  })

  it('still sends when screening fails, and tells only the officer', async () => {
    const { buyer } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'pass' })
    await declareSourceOfFunds(await open(buyer.token), source)
    const ctx = await open(buyer.token)
    ctx.gateways = { ...ctx.gateways, identity: { ...ctx.gateways.identity, screen: async () => { throw new Error('provider down') } } }
    expect(await submitLinkFlow(ctx)).toEqual({ submitted: true })
    expect((await h.host.store.parties.get(REALTY, buyer.party.id))?.status).toBe('submitted')
    expect(await eventKinds(buyer.party.id)).toContain('screening.failed')
    const agent = h.as('agent')
    expect((await agent.store.events.list(agent.caller as never, REALTY, { subjectId: buyer.party.id })).map((event) => event.kind)).not.toContain('screening.failed')
  })

  it('walks a company buying with one owner from link to submitted, and decides nothing', async () => {
    const { company } = await deal()
    await giveLinkConsent(await open(company.token), consent)
    await runIdentityCheck(await open(company.token), { simulatedOutcome: 'pass' })
    const owner = await declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'person', displayName: 'Demo Owner One', ownershipPercent: 100 })
    await declareSourceOfFunds(await open(company.token), { ...source, sourceType: 'business_income' })
    await submitLinkFlow(await open(company.token))
    const ownerToken = owner.ownerLink?.url.split('/l/')[1] ?? ''
    await giveLinkConsent(await open(ownerToken), consent)
    await runIdentityCheck(await open(ownerToken), { simulatedOutcome: 'pass' })
    await submitLinkFlow(await open(ownerToken))
    for (const id of [company.party.id, owner.ownerPartyId]) expect((await h.host.store.parties.get(REALTY, id))?.status).toBe('submitted')
    expect(await h.host.store.decisions.list(REALTY, { subjectId: company.party.id })).toEqual([])
  })
})

describe('a link holder and everyone else', () => {
  it('gets nothing about another party on the same deal, or about screening, risk and decisions', async () => {
    const { buyer, company } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    await runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'pass' })
    h.gateways.outcomes.set(buyer.party.id, 'partial_match')
    await runScreening(h.as('agent'), { partyId: buyer.party.id })
    const view = await linkFlowView(await open(buyer.token))
    const text = JSON.stringify(view)
    expect(text).not.toMatch(/Demo Flow Holdings|Demo Seller Flow|Demo Link Court/)
    expect(text).not.toContain(company.party.id)
    expect(text).not.toMatch(/match|screen|risk|rating|decision|status|cleared|declined|submitted|sumsub|applicant/i)
    expect(Object.keys(view).sort()).toEqual(['canSubmit', 'consent', 'funds', 'identity', 'namedInTrust', 'next', 'organisation', 'owners', 'party', 'role', 'steps', 'stepsDone'])
    /* Countries pass: the holder's own countries, which the identity step lets them set or correct. */
    expect(Object.keys(view.party).sort()).toEqual(['displayName', 'id', 'kind', 'nationalityCountry', 'residenceCountry'])
  })

  it('shows the same owner progress whatever an officer has decided about that owner', async () => {
    const view = await linkFlowView(h.viaLink({ kind: 'link', orgId: REALTY, linkId: 'none', partyId: h.seed.parties.demoHoldings, dealId: h.seed.deals.marinaGate }))
    const progress = view.owners?.entities.flatMap((entity) => entity.owners.map((owner) => owner.progress))
    expect(progress?.length).toBeGreaterThan(0)
    for (const value of progress ?? []) expect(['waiting', 'started', 'sent', null]).toContain(value)
  })
})

describe('review: nothing happens before the person agrees', () => {
  it('refuses an identity check, an owner, a source of funds and an upload before consent is recorded', async () => {
    const { buyer, company } = await deal()
    expect(await code(runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'pass' }))).toBe('blocked')
    expect(await code(declareSourceOfFunds(await open(buyer.token), source))).toBe('blocked')
    expect(await code(declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'person', displayName: 'Demo Owner Early', ownershipPercent: 100 }))).toBe('blocked')
    expect(await code(uploadLinkDocument(await open(buyer.token), { contentType: 'application/pdf', bytes: pdf() }))).toBe('blocked')
    expect(await h.host.store.verifications.list(REALTY, { partyId: buyer.party.id })).toEqual([])
    expect(await h.host.store.partyLinks.list(REALTY, { parentPartyId: company.party.id })).toEqual([])
    expect(await eventKinds(buyer.party.id)).toEqual(['party.added', 'link.issued'])
  })

  it('reads consent from the recorded consent, not from where the party stands', async () => {
    const { buyer } = await deal()
    /* An officer can move a party on while its link is still open. That is not the person agreeing. */
    await h.host.store.parties.update(REALTY, buyer.party.id, { status: 'on_hold' })
    const view = await linkFlowView(await open(buyer.token))
    expect(view.consent.given).toBe(false)
    expect(view.next).toBe('consent')
    expect(await code(runIdentityCheck(await open(buyer.token), { simulatedOutcome: 'pass' }))).toBe('blocked')
    await giveLinkConsent(await open(buyer.token), consent)
    expect((await linkFlowView(await open(buyer.token))).consent.given).toBe(true)
  })

  it('takes uploads only for the holder, after consent, and only where the flow asks about money', async () => {
    const { buyer, company } = await deal()
    await giveLinkConsent(await open(buyer.token), consent)
    const stored = await uploadLinkDocument(await open(buyer.token), { contentType: 'application/pdf', bytes: pdf() })
    expect(stored.path).toContain(`/${buyer.party.id}/`)
    expect(await code(uploadLinkDocument(h.as('agent'), { contentType: 'application/pdf', bytes: pdf() }))).toBe('not_permitted')
    await giveLinkConsent(await open(company.token), consent)
    await runIdentityCheck(await open(company.token), { simulatedOutcome: 'pass' })
    const owner = await declareOwner(await open(company.token), { parentPartyId: company.party.id, type: 'person', displayName: 'Demo Owner Upload', ownershipPercent: 100 })
    const ownerToken = owner.ownerLink?.url.split('/l/')[1] ?? ''
    await giveLinkConsent(await open(ownerToken), consent)
    expect(await code(uploadLinkDocument(await open(ownerToken), { contentType: 'application/pdf', bytes: pdf() }))).toBe('blocked')
  })
})
