/**
 * Adds what e2e/buyer-time.spec.ts needs to a freshly seeded local store: one
 * deal with one overseas buyer who has not opened their link (brief section
 * 1: "An overseas buyer finishes on a phone in under 10 minutes"), and a
 * second deal with an overseas company buying (timing pass, question 192). Run after
 * seed:reset and before the server starts, against the same
 * IDENTLAYER_DATA_DIR. It goes through the use-cases as the demo agent, like
 * scripts/link-e2e-fixtures.ts, and writes the token to
 * `buyer-time-fixtures.json` in the data directory. Local mode only.
 * Everything it creates is fake.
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
import { addOwner, addParty, createDeal, issuePartyLink, type Ctx } from '../src/server/usecases'

export interface BuyerTimeFixtures {
  dealId: string
  buyer: { partyId: string; name: string; token: string }
  /** A company buying on its own deal, whose link lists two owners (timing pass, question 192). */
  company: { dealId: string; partyId: string; name: string; token: string }
  /** A trust buying on its own deal, a legal arrangement, whose link lists two people behind it (sector link timing, 11 December 2026). */
  trust: { dealId: string; partyId: string; name: string; token: string }
  /** Two more trusts, each on a deal of its own, whose links the trust screenshots open at 390 and at 1440 (trusts pass, 11 December 2026). */
  trustShots: Array<{ dealId: string; partyId: string; name: string; token: string }>
  /** A seller on a deal of their own, an overseas person (copy pass, 11 December 2026). */
  seller: { dealId: string; partyId: string; name: string; token: string }
  /**
   * A company and a trust each recorded as an owner of a company buying, each given a link of its own by the
   * agent (issuePartyLink takes any party), as an officer can (copy pass, 11 December 2026).
   */
  ownerCompany: { partyId: string; name: string; token: string }
  ownerTrust: { partyId: string; name: string; token: string }
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The buyer time fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const agent = PERSONAS.find((persona) => persona.id === 'agent')
  if (agent === undefined) throw new Error('The demo agent is missing')
  const now = new Date()
  const ctx: Ctx = buildUserCtx(
    { store: host.store, gateways, baseUrl: baseUrl(), now, system },
    { userId: agent.userId, orgId: agent.orgId, role: agent.role, orgType: DEMO_ORGS.realty.type },
  )

  const { deal } = await createDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo Harbour Point', unit: '1407', permitOrTitleReference: 'DEMO-TITLE-1407', tenure: 'freehold', priceAed: 2_100_000 })
  /* Overseas: lives in the United Kingdom, a national of India. Neither country is on a high-risk list. */
  const name = 'Demo Buyer Okafor'
  const { party } = await addParty(ctx, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: name, residenceCountry: 'GB', nationalityCountry: 'IN' })
  const link = await issuePartyLink(ctx, { partyId: party.id, dealId: deal.id })
  /*
   * Timing pass (11 December 2026, question 192): a company buying on a deal of its own, registered and based in the
   * United Kingdom, whose link the spec walks with two owners. Each owner's own link is made by that walk, as a
   * company makes it, not here.
   */
  const { deal: companyDeal } = await createDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo Harbour Point', unit: '1502', permitOrTitleReference: 'DEMO-TITLE-1502', tenure: 'freehold', priceAed: 3_400_000 })
  const companyName = 'Demo Thames Holdings'
  const { party: company } = await addParty(ctx, { dealId: companyDeal.id, side: 'buyer', kind: 'company', displayName: companyName, residenceCountry: 'GB', nationalityCountry: 'GB' })
  const companyLink = await issuePartyLink(ctx, { partyId: company.id, dealId: companyDeal.id })
  /*
   * Sector link timing (11 December 2026): a trust buying on a deal of its own, a legal arrangement set up and run
   * in the United Kingdom. Its link has the same steps as a company's (the pack's legal_arrangement checks include
   * beneficial ownership and source of funds), so the spec walks it with two people behind it.
   */
  const { deal: trustDeal } = await createDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo Harbour Point', unit: '1603', permitOrTitleReference: 'DEMO-TITLE-1603', tenure: 'freehold', priceAed: 2_800_000 })
  const trustName = 'Demo Avon Family Trust'
  const { party: trust } = await addParty(ctx, { dealId: trustDeal.id, side: 'buyer', kind: 'legal_arrangement', displayName: trustName, residenceCountry: 'GB', nationalityCountry: 'GB' })
  const trustLink = await issuePartyLink(ctx, { partyId: trust.id, dealId: trustDeal.id })
  /*
   * Trusts pass (11 December 2026): one fresh trust link for each screenshot width, since a link that has been
   * agreed to opens on a later step.
   */
  const trustShots: BuyerTimeFixtures['trustShots'] = []
  for (const unit of ['1604', '1605']) {
    const { deal: shotDeal } = await createDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo Harbour Point', unit, permitOrTitleReference: `DEMO-TITLE-${unit}`, tenure: 'freehold', priceAed: 2_800_000 })
    const { party: shotTrust } = await addParty(ctx, { dealId: shotDeal.id, side: 'buyer', kind: 'legal_arrangement', displayName: trustName, residenceCountry: 'GB', nationalityCountry: 'GB' })
    const shotLink = await issuePartyLink(ctx, { partyId: shotTrust.id, dealId: shotDeal.id })
    trustShots.push({ dealId: shotDeal.id, partyId: shotTrust.id, name: trustName, token: shotLink.token })
  }
  /*
   * Copy pass (11 December 2026): a seller's link, walked apart from a buyer's. An overseas person selling on a deal of
   * their own, living in the United Kingdom, a national of Canada.
   */
  const { deal: sellerDeal } = await createDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo Harbour Point', unit: '1701', permitOrTitleReference: 'DEMO-TITLE-1701', tenure: 'freehold', priceAed: 1_900_000 })
  const sellerName = 'Demo Seller Achterberg'
  const { party: seller } = await addParty(ctx, { dealId: sellerDeal.id, side: 'seller', kind: 'individual', displayName: sellerName, residenceCountry: 'GB', nationalityCountry: 'CA' })
  const sellerLink = await issuePartyLink(ctx, { partyId: seller.id, dealId: sellerDeal.id })
  /*
   * Copy pass: a company buying whose owners include a company (60 per cent) and a trust (40 per cent), each given
   * a link of its own. Each such link has the owners step and no money step (core linkFlowSteps).
   */
  const { deal: ownersDeal } = await createDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo Harbour Point', unit: '1702', permitOrTitleReference: 'DEMO-TITLE-1702', tenure: 'freehold', priceAed: 4_200_000 })
  const { party: parent } = await addParty(ctx, { dealId: ownersDeal.id, side: 'buyer', kind: 'company', displayName: 'Demo Medway Holdings', residenceCountry: 'GB', nationalityCountry: 'GB' })
  const ownerCompanyName = 'Demo Kennet Investments'
  /* A country on record: the simulator now refuses a company applicant with none, as Sumsub would (core identityStartPrecheck, parity pass). */
  const { owner: ownerCompany } = await addOwner(ctx, { parentPartyId: parent.id, kind: 'company', displayName: ownerCompanyName, ownershipPercent: 60, controlBasis: 'shares', residenceCountry: 'GB' })
  const ownerCompanyLink = await issuePartyLink(ctx, { partyId: ownerCompany.id, dealId: null })
  const ownerTrustName = 'Demo Lune Family Trust'
  const { owner: ownerTrust } = await addOwner(ctx, { parentPartyId: parent.id, kind: 'legal_arrangement', displayName: ownerTrustName, ownershipPercent: 40, controlBasis: 'shares' })
  const ownerTrustLink = await issuePartyLink(ctx, { partyId: ownerTrust.id, dealId: null })
  const fixtures: BuyerTimeFixtures = {
    dealId: deal.id,
    buyer: { partyId: party.id, name, token: link.token },
    company: { dealId: companyDeal.id, partyId: company.id, name: companyName, token: companyLink.token },
    trust: { dealId: trustDeal.id, partyId: trust.id, name: trustName, token: trustLink.token },
    trustShots,
    seller: { dealId: sellerDeal.id, partyId: seller.id, name: sellerName, token: sellerLink.token },
    ownerCompany: { partyId: ownerCompany.id, name: ownerCompanyName, token: ownerCompanyLink.token },
    ownerTrust: { partyId: ownerTrust.id, name: ownerTrustName, token: ownerTrustLink.token },
  }
  fs.writeFileSync(path.join(dir, 'buyer-time-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Buyer time fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
