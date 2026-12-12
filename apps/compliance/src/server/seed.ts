/**
 * The demo seed: "Demo Realty" and the organisations around it.
 *
 * Everything a person could do through the product is done here through the
 * same use-cases, as the persona who would do it, so the record holds an
 * event for every step and the access rules are exercised on the way in.
 * Only the things that have no use-case yet (creating an organisation, adding
 * a member, recording an officer approval: sign-up and team are M6) are
 * written to the store directly, each with its own event.
 *
 * It is deterministic: every time comes from the seed clock passed in, every
 * id from a counter, every link token from a counter-based byte source. The
 * same clock gives the same data, byte for byte.
 *
 * All of it is fake. Names contain "Demo". Reference numbers start with DEMO-.
 */
import { createSlidingWindowRateLimiter, dubaiDate, dubaiStartOf, hashCanonical, sha256Hex, type Caller, type OrgType, type Role } from '@identlayer/core'
import { buildLinkCtx, buildUserCtx, type CtxBase } from './ctx-factory'
import type { LocalGateways } from './gateways'
import type { LocalHost } from './local-host'
import { DEMO_ORGS, DEMO_PEOPLE, PERSONAS, type PersonaId } from './personas'
import { seedEngagementDemos, type EngagementSeedResult } from './seed-engagements'
import { createSystemPort } from './system'
import { UNDO_ATTEMPTS } from './usecases/_undo'
import {
  addCustodyDocument,
  addOwner,
  addParty,
  assessDealerRisk,
  openSupplierFile,
  recordDealerSale,
  recordSupplierCheck,
  recordSupplierOrigin,
  applyVerificationResult,
  assessPartyRisk,
  completePartyLink,
  createDeal,
  flagSuspicion,
  issueBuyerFile,
  issuePartyLink,
  openPartyLink,
  recordConsent,
  recordDecision,
  recordMatchDecision,
  recordPayment,
  runScreening,
  shareBuyerFile,
  startVerification,
  submitSourceOfFunds,
  uploadPartyDocument,
  verifySourceOfFunds,
  type Ctx,
} from './usecases'

/** Text version of the consent wording the demo parties "saw". */
const CONSENT_VERSION = 'demo-1'
const DAY = 86_400_000
const HOUR = 3_600_000
const MINUTE = 60_000

export interface SeedOptions {
  /** The moment the demo is "now". Every date in the seed is counted back from it. */
  clock: Date
  gateways: LocalGateways
  baseUrl: string
  /**
   * Also assign the managed officer to Demo Realty as an officer who assists
   * without being named, so the desk has a client whose console stays closed
   * to them. Off by default; `IDENTLAYER_SEED_DESK_DEMO=1` turns it on (the
   * desk's e2e run does).
   */
  deskDemo?: boolean
  /**
   * Also script the reuse demo (M10): Demo Buyer Haddad, who passed the
   * identity check at Demo Realty, is buying again through Demo Estates and
   * holds an open link there. Off by default; `IDENTLAYER_SEED_REUSE_DEMO=1`
   * turns it on (the reuse e2e run does). The step shows only where the
   * `reusableIdentity` flag is on (src/config/flags.ts).
   */
  reuseDemo?: boolean
  /**
   * Also record two clean-ups on the platform's operator queue
   * (/admin/operator), as a failed sign-up and a failed officer approval
   * would: one account to remove, tried three times, and one membership to
   * take out, not tried; and store one officer approval letter no approval
   * names (/admin/unclaimed-documents). Off by default; `IDENTLAYER_SEED_OPERATOR_DEMO=1`
   * turns it on (e2e/operator.spec.ts does).
   */
  operatorDemo?: boolean
  /**
   * Also start a deal whose company buyer has named an owner who has not
   * sent their steps, so the officer's deal page shows that owner's link
   * panel (robustness pass, 10 December 2026). Off by default;
   * `IDENTLAYER_SEED_OWNER_LINK_DEMO=1` turns it on (e2e/officer-deal.spec.ts
   * does).
   */
  ownerLinkDemo?: boolean
}

export interface SeedResult {
  clock: string
  orgs: typeof DEMO_ORGS
  deals: Record<'marinaGate' | 'creekVista' | 'palmCourt' | 'harbourRow' | 'cleared' | 'declined' | 'highRisk' | 'estates', string>
  parties: Record<'demoHoldings' | 'creekVistaBuyer' | 'palmCourtBuyer' | 'harbourRowBuyer' | 'highRiskBuyer', string>
  /** A party link that is still open, for trying the buyer flow. Demo only: a real token is never stored. */
  openLink: { token: string; url: string; partyId: string }
  /** Demo Gold and Gems (M12): the dealer's sales and its supplier files. */
  dealer: Record<'saleBelowThreshold' | 'saleCash' | 'saleEntityWire' | 'saleCleared' | 'supplier' | 'supplierNew', string>
  /** Only with the reuse demo: the Demo Estates link of the buyer who passed the identity check at Demo Realty. */
  /** Demo Corporate Services and Demo Audit and Accounting (M13): one engagement each. */
  engagements: EngagementSeedResult
  reuse?: { token: string; url: string; partyId: string; dealId: string; sourcePartyId: string }
  /** Only with the owner link demo: the deal, its company buyer and the owner who has not sent their steps; `desk` is the same at Demo Estates, for the desk. */
  ownerLink?: { dealId: string; companyPartyId: string; ownerPartyId: string; desk: { dealId: string; companyPartyId: string; ownerPartyId: string } }
}

/** The hour on a Dubai wall clock the default seed runs at. Our own choice: a working morning, so the greeting and "today" read naturally. */
export const SEED_DUBAI_HOUR = 10

/**
 * The seed clock for a run that was not given one: ten in the morning in
 * Dubai on today's Dubai business date (core dubaiDate and dubaiStartOf,
 * platform/dubai-date.ts, IANA Asia/Dubai, UTC+4). Before the parity pass it
 * was six in the morning UTC of the UTC date, so from 20:00 to 24:00 UTC
 * (midnight to 04:00 in Dubai) the seed's "today" was the day before the
 * app's. Before 10:00 in Dubai the seed sits up to ten hours ahead of the
 * real clock, as six in the morning UTC did before.
 */
export function defaultSeedClock(today: Date = new Date()): Date {
  return new Date(dubaiStartOf(dubaiDate(today)).getTime() + SEED_DUBAI_HOUR * 60 * 60 * 1000)
}

export async function seedDemo(host: LocalHost, options: SeedOptions): Promise<SeedResult> {
  const { store } = host
  const clock = options.clock
  let counter = 0
  host.setIdSource(() => `demo-${String((counter += 1)).padStart(5, '0')}`)
  let randomCounter = 0
  const random = (size: number): Uint8Array => {
    const bytes = Buffer.from(sha256Hex(`demo-seed-random-${(randomCounter += 1)}`), 'hex')
    return new Uint8Array(bytes.subarray(0, size))
  }
  const system = createSystemPort(store)
  const limiter = createSlidingWindowRateLimiter({ limit: 1000, windowMs: MINUTE, now: () => clock.getTime() })

  /** A moment before the seed clock. Also moves the store's own clock there, so `createdAt` agrees with the events. */
  let current = clock
  const at = (daysAgo: number, hoursAgo = 0, minutesAgo = 0): Date => {
    current = new Date(clock.getTime() - daysAgo * DAY - hoursAgo * HOUR - minutesAgo * MINUTE)
    host.setNow(current)
    return current
  }
  /** One minute later, so the steps of one sitting keep their order. */
  const tick = (): Date => {
    current = new Date(current.getTime() + MINUTE)
    host.setNow(current)
    return current
  }
  const base = (): CtxBase => ({ store, gateways: options.gateways, baseUrl: options.baseUrl, now: current, system, random })

  const callerOf = (userId: string): Caller => {
    const person = DEMO_PEOPLE.find((item) => item.userId === userId)
    const org = Object.values(DEMO_ORGS).find((item) => item.id === person?.orgId)
    if (!person || !org) throw new Error(`Unknown demo person ${userId}`)
    return { userId: person.userId, orgId: person.orgId, role: person.role, orgType: org.type }
  }
  const as = (persona: PersonaId, orgId?: string): Ctx => {
    const person = PERSONAS.find((item) => item.id === persona)
    if (!person) throw new Error(`Unknown persona ${persona}`)
    return buildUserCtx(base(), callerOf(person.userId), orgId)
  }
  const asUser = (userId: string): Ctx => buildUserCtx(base(), callerOf(userId))
  const viaLink = async (token: string): Promise<Ctx> => {
    const opened = await openPartyLink({ system, now: current, rateLimiter: limiter }, { token, clientKey: 'seed' })
    if (!opened.ok) throw new Error('The seed could not open a link it had just issued')
    return buildLinkCtx(base(), opened.actor)
  }
  const systemEvent = (orgId: string, subjectType: string, subjectId: string, kind: string, summary: string, payload: unknown) =>
    store.events.append(orgId, { subjectType, subjectId, kind, actor: 'system:seed', summary, payloadHash: hashCanonical(payload), at: current.toISOString(), officerOnly: false })

  /**
   * Demo Gold and Gems (M12): a dealer in precious metals and stones, on the
   * ae.dpms pack. A demo organisation only: the sector is not open to
   * customers (src/config/availability.ts). Three sales at the counter, one
   * of them in cash at the dealer report amount and one by wire for a
   * company, one customer who went through every step and was cleared, and
   * two gold supplier files.
   */
  const seedDealer = async (): Promise<SeedResult['dealer']> => {
    const orgId = DEMO_ORGS.dealer.id
    at(6, 8)
    const approval = await store.officerApprovals.append(orgId, {
      userId: 'user-demo-dealer-officer',
      kind: 'officer',
      outsourced: false,
      moetApprovalReference: 'DEMO-MOET-0003',
      documentPath: null,
      approvedAt: current.toISOString(),
    })
    await systemEvent(orgId, 'officer_approval', approval.id, 'officer_approval.recorded', 'Officer approval recorded', { kind: 'officer' })
    const day = () => dubaiDate(current)

    at(5, 3)
    const cleared = await recordDealerSale(as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Customer Farah', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Diamond ring, 1.2 carat',
      reference: 'DEMO-INV-0101',
      amountAed: 75_000,
      method: 'bank_transfer',
      paidOn: day(),
    })
    tick()
    const farahLink = await issuePartyLink(as('dealer-sales'), { partyId: cleared.customerId, dealId: cleared.saleId, email: 'demo.customer.farah@example.test' })
    await identityThroughLink(farahLink.token, cleared.customerId)
    const farahFunds = await fundsThroughLink(farahLink.token, cleared.customerId, cleared.saleId, 'salary')
    await submitThroughLink(farahLink.token)
    tick()
    await runScreening(as('dealer-sales'), { partyId: cleared.customerId })
    at(4, 6)
    await verifySourceOfFunds(as('dealer-officer'), { sourceOfFundsId: farahFunds, note: 'Demo note: the salary statement covers the purchase.' })
    tick()
    await assessDealerRisk(as('dealer-officer'), { partyId: cleared.customerId, context: 'customer', onboardingChannel: 'face_to_face' })
    tick()
    await recordDecision(as('dealer-officer'), { subjectType: 'deal', subjectId: cleared.saleId, decision: 'proceed', reason: 'Demo reason: identity, funds and screening complete, rating low.' })

    at(2, 5)
    const below = await recordDealerSale(as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Customer Haddad', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold bangles, 21 carat',
      reference: 'DEMO-INV-0102',
      amountAed: 54_000,
      method: 'cash',
      paidOn: day(),
    })
    at(1, 7)
    const cash = await recordDealerSale(as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Customer Ito', residenceCountry: 'JP', nationalityCountry: 'JP' },
      goods: 'Gold coins, 22 carat',
      reference: 'DEMO-INV-0103',
      amountAed: 62_500,
      method: 'cash',
      paidOn: day(),
    })
    at(1, 3)
    const entity = await recordDealerSale(as('dealer-sales'), {
      newCustomer: { kind: 'company', displayName: 'Demo Jewellery Trading LLC', residenceCountry: 'AE', nationalityCountry: null },
      goods: 'Gold bars, 2 kilograms',
      reference: 'DEMO-INV-0104',
      amountAed: 180_000,
      method: 'bank_transfer',
      paidOn: day(),
    })

    at(3, 4)
    const supplier = await openSupplierFile(as('dealer-officer'), { kind: 'company', displayName: 'Demo Refining Supplies FZE', country: 'AE' })
    tick()
    await recordSupplierOrigin(as('dealer-officer'), { supplierId: supplier.supplierId, originCountry: null, goldForm: 'melted_recyclable', description: 'Demo description: recycled jewellery gold collected from retail trade-ins, melted into bars by the supplier.' })
    tick()
    await addCustodyDocument(as('dealer-officer'), { supplierId: supplier.supplierId, kind: 'proof_of_origin', reference: 'DEMO-COO-0001', issuedOn: day(), note: 'Demo note: declaration of recycled origin.' })
    tick()
    await addCustodyDocument(as('dealer-officer'), { supplierId: supplier.supplierId, kind: 'weight_and_assay', reference: 'DEMO-ASSAY-0001', issuedOn: day(), note: '' })
    tick()
    await recordSupplierCheck(as('dealer-officer'), { supplierId: supplier.supplierId, requirementId: 'supplier_check.verify_before_transaction', outcome: 'done', note: 'Demo note: trade licence and the manager identity document seen and checked.' })
    tick()
    await recordSupplierCheck(as('dealer-officer'), { supplierId: supplier.supplierId, requirementId: 'supplier_check.beneficial_owners', outcome: 'done', note: 'Demo note: one owner at 100 per cent, identity verified.' })
    tick()
    await recordSupplierCheck(as('dealer-officer'), { supplierId: supplier.supplierId, requirementId: 'supplier_check.payments', outcome: 'could_not_complete', note: 'Demo note: the supplier asked to be paid part in cash and has not explained why.' })
    at(0, 20)
    const fresh = await openSupplierFile(as('dealer-officer'), { kind: 'individual', displayName: 'Demo Supplier Mensah', country: 'GH' })

    return {
      saleBelowThreshold: below.saleId,
      saleCash: cash.saleId,
      saleEntityWire: entity.saleId,
      saleCleared: cleared.saleId,
      supplier: supplier.supplierId,
      supplierNew: fresh.supplierId,
    }
  }

  /* Organisations and people ------------------------------------------------ */

  at(30)
  const orgDetails: Record<string, { licence: string | null; authority: string | null; kind: 'mainland' | null; goaml: string | null; accent: string | null; packs: string[]; plan: string | null }> = {
    [DEMO_ORGS.realty.id]: { licence: 'DEMO-TL-0001', authority: 'MoET', kind: 'mainland', goaml: 'DEMO-GOAML-0001', accent: '#0A6B5E', packs: ['ae.real_estate'], plan: 'brokerage' },
    [DEMO_ORGS.estates.id]: { licence: 'DEMO-TL-0002', authority: 'MoET', kind: 'mainland', goaml: 'DEMO-GOAML-0002', accent: null, packs: ['ae.real_estate'], plan: 'brokerage_managed' },
    [DEMO_ORGS.developments.id]: { licence: 'DEMO-TL-0003', authority: null, kind: null, goaml: null, accent: null, packs: [], plan: 'developer' },
    [DEMO_ORGS.desk.id]: { licence: null, authority: null, kind: null, goaml: null, accent: null, packs: [], plan: null },
    [DEMO_ORGS.platform.id]: { licence: null, authority: null, kind: null, goaml: null, accent: null, packs: [], plan: null },
    [DEMO_ORGS.dealer.id]: { licence: 'DEMO-TL-0004', authority: 'MoET', kind: 'mainland', goaml: 'DEMO-GOAML-0004', accent: null, packs: ['ae.dpms'], plan: null },
    [DEMO_ORGS.csp.id]: { licence: 'DEMO-TL-0010', authority: 'MoET', kind: 'mainland', goaml: 'DEMO-GOAML-0010', accent: null, packs: ['ae.csp'], plan: null },
    [DEMO_ORGS.auditors.id]: { licence: 'DEMO-TL-0011', authority: 'MoET', kind: 'mainland', goaml: 'DEMO-GOAML-0011', accent: null, packs: ['ae.auditors'], plan: null },
  }
  for (const org of Object.values(DEMO_ORGS)) {
    const details = orgDetails[org.id]
    if (!details) throw new Error(`No details for ${org.id}`)
    tick()
    await store.organisations.insert({
      id: org.id,
      type: org.type as OrgType,
      name: org.name,
      slug: org.name.toLowerCase().replace(/\s+/g, '-'),
      tradeLicenceNumber: details.licence,
      licensingAuthority: details.authority,
      jurisdictionKind: details.kind,
      goamlOrgReference: details.goaml,
      branding: { logoPath: null, accentColour: details.accent },
      sectorPackIds: [...org.packs],
      plan: details.plan,
    })
    await systemEvent(org.id, 'organisation', org.id, 'organisation.created', 'Organisation created', { type: org.type })
  }
  for (const person of DEMO_PEOPLE) {
    tick()
    const role: Role = person.role
    const membership = await store.memberships.insert(person.orgId, { userId: person.userId, role, mfaRequired: role !== 'agent' && role !== 'viewer' })
    await systemEvent(person.orgId, 'membership', membership.id, 'membership.added', 'Member added', { role })
  }
  tick()
  const approval = await store.officerApprovals.append(DEMO_ORGS.realty.id, {
    userId: 'user-demo-officer',
    kind: 'officer',
    outsourced: false,
    moetApprovalReference: 'DEMO-MOET-0001',
    documentPath: null,
    approvedAt: current.toISOString(),
  })
  await systemEvent(DEMO_ORGS.realty.id, 'officer_approval', approval.id, 'officer_approval.recorded', 'Officer approval recorded', { kind: 'officer' })
  tick()
  const assignment = await store.managedAssignments.insert(DEMO_ORGS.desk.id, {
    clientOrgId: DEMO_ORGS.estates.id,
    userId: 'user-demo-managed-officer',
    namedAsOfficer: true,
    /* Demo Estates chose the managed service plan at setup (above): the plan recorded with the assignment (trusts leftovers pass). */
    clientPlan: 'managed',
  })
  await systemEvent(DEMO_ORGS.estates.id, 'managed_assignment', assignment.id, 'managed_assignment.added', 'Managed officer named for this organisation', { namedAsOfficer: true })
  const outsourced = await store.officerApprovals.append(DEMO_ORGS.estates.id, {
    userId: 'user-demo-managed-officer',
    kind: 'officer',
    outsourced: true,
    moetApprovalReference: 'DEMO-MOET-0002',
    documentPath: null,
    approvedAt: current.toISOString(),
  })
  await systemEvent(DEMO_ORGS.estates.id, 'officer_approval', outsourced.id, 'officer_approval.recorded', 'Officer approval recorded', { kind: 'officer', outsourced: true })

  /* Building blocks, each a short run of use-cases ---------------------------- */

  interface DealSpec {
    agent: PersonaId
    community: string
    unit: string
    priceAed: number
    reference: string
  }
  const startDeal = async (spec: DealSpec): Promise<string> => {
    const { deal } = await createDeal(as(spec.agent), {
      type: 'sale',
      emirate: 'Dubai',
      community: spec.community,
      unit: spec.unit,
      permitOrTitleReference: spec.reference,
      tenure: 'freehold',
      priceAed: spec.priceAed,
    })
    return deal.id
  }

  interface PartySpec {
    side: 'buyer' | 'seller'
    kind: 'individual' | 'company'
    name: string
    residence?: string
    nationality?: string
  }
  const invite = async (agent: PersonaId, dealId: string, spec: PartySpec, ttlHours?: number) => {
    tick()
    const { party } = await addParty(as(agent), {
      dealId,
      side: spec.side,
      kind: spec.kind,
      displayName: spec.name,
      residenceCountry: spec.residence ?? 'AE',
      nationalityCountry: spec.nationality ?? 'AE',
    })
    tick()
    const link = await issuePartyLink(as(agent), {
      partyId: party.id,
      dealId,
      email: `${spec.name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.test`,
      ...(ttlHours !== undefined ? { ttlHours } : {}),
    })
    return { partyId: party.id, token: link.token, url: link.url }
  }

  /** The party's own steps through their link: consent, identity, source of funds. */
  const identityThroughLink = async (token: string, partyId: string, shareConsent = false) => {
    tick()
    await recordConsent(await viaLink(token), { partyId, kind: 'checks', textVersion: CONSENT_VERSION, locale: 'en', accepted: true })
    if (shareConsent) {
      tick()
      await recordConsent(await viaLink(token), { partyId, kind: 'share_with_developer', textVersion: CONSENT_VERSION, locale: 'en', accepted: true })
    }
    tick()
    const started = await startVerification(await viaLink(token), { partyId })
    tick()
    await applyVerificationResult(await viaLink(token), { verificationId: started.verificationId })
  }
  const fundsThroughLink = async (token: string, partyId: string, dealId: string, sourceType: 'salary' | 'savings' | 'sale_of_property' | 'business_income') => {
    tick()
    /* Not a readable PDF: a few synthetic bytes that start the way one does, so the upload rules are exercised. */
    const bytes = new TextEncoder().encode(`%PDF-1.4\n% Demo document for ${partyId}. This file is synthetic.\n`)
    const stored = await uploadPartyDocument(await viaLink(token), { partyId, fileName: 'demo-statement.pdf', contentType: 'application/pdf', bytes })
    tick()
    const { sourceOfFunds } = await submitSourceOfFunds(await viaLink(token), {
      partyId,
      dealId,
      sourceType,
      description: 'Demo description of where the money for this purchase comes from.',
      documents: [{ path: stored.path, sha256: stored.sha256 }],
    })
    return sourceOfFunds.id
  }
  const submitThroughLink = async (token: string) => {
    tick()
    await completePartyLink(await viaLink(token))
  }
  /** A person who finishes everything in one sitting. Returns the source of funds id for the officer to verify. */
  const completeIndividual = async (agent: PersonaId, dealId: string, spec: PartySpec, shareConsent = false) => {
    const invited = await invite(agent, dealId, spec)
    await identityThroughLink(invited.token, invited.partyId, shareConsent)
    const fundsId = await fundsThroughLink(invited.token, invited.partyId, dealId, spec.side === 'seller' ? 'sale_of_property' : 'savings')
    await submitThroughLink(invited.token)
    tick()
    await runScreening(as(agent), { partyId: invited.partyId })
    return { ...invited, fundsId }
  }

  /* Demo Realty ---------------------------------------------------------------- */

  /* 1. A deal that went all the way: both sides checked, funds verified, risk low, decision recorded. */
  at(9, 3)
  const cleared = await startDeal({ agent: 'agent', community: 'Marina Gate 2', unit: '1203', priceAed: 2_100_000, reference: 'DEMO-TITLE-1203' })
  const clearedBuyer = await completeIndividual('agent', cleared, { side: 'buyer', kind: 'individual', name: 'Demo Buyer Haddad' }, true)
  const clearedSeller = await completeIndividual('agent', cleared, { side: 'seller', kind: 'individual', name: 'Demo Seller Rao' })
  tick()
  await recordPayment(as('agent'), { dealId: cleared, payerPartyId: clearedBuyer.partyId, method: 'bank_transfer', amountAed: 2_100_000, paidOn: dubaiDate(current) })
  at(8, 2)
  for (const party of [clearedBuyer, clearedSeller]) {
    tick()
    await verifySourceOfFunds(as('officer'), { sourceOfFundsId: party.fundsId, note: 'Demo note: the documents agree with what the party described.' })
    tick()
    await assessPartyRisk(as('officer'), { partyId: party.partyId, dealId: cleared, onboardingChannel: 'face_to_face' })
  }
  tick()
  await recordDecision(as('officer'), { subjectType: 'deal', subjectId: cleared, decision: 'proceed', reason: 'Demo reason: checks complete on both sides, rating low, nothing outstanding.' })
  tick()
  const clearedFile = await issueBuyerFile(as('officer'), { dealId: cleared, partyId: clearedBuyer.partyId })
  tick()
  await shareBuyerFile(as('officer'), { fileId: clearedFile.file.id, toOrgId: DEMO_ORGS.developments.id })

  /* 2. A deal the officer declined, after a partial match call and a flagged suspicion. */
  at(7, 5)
  const declined = await startDeal({ agent: 'agent-2', community: 'Demo Gardens', unit: 'Villa 7', priceAed: 5_600_000, reference: 'DEMO-TITLE-0007' })
  const declinedBuyer = await invite('agent-2', declined, { side: 'buyer', kind: 'individual', name: 'Demo Buyer Volkov', residence: 'AE' })
  options.gateways.outcomes.set(declinedBuyer.partyId, 'partial_match')
  await identityThroughLink(declinedBuyer.token, declinedBuyer.partyId)
  await fundsThroughLink(declinedBuyer.token, declinedBuyer.partyId, declined, 'business_income')
  await submitThroughLink(declinedBuyer.token)
  tick()
  await runScreening(as('agent-2'), { partyId: declinedBuyer.partyId })
  at(6, 4)
  const declinedMatches = await store.screenings.list(DEMO_ORGS.realty.id, { partyId: declinedBuyer.partyId })
  const declinedMatch = declinedMatches.flatMap((screening) => screening.matches)[0]
  if (!declinedMatch) throw new Error('The seed expected a simulated match')
  await recordMatchDecision(as('officer'), {
    partyId: declinedBuyer.partyId,
    listEntryReference: declinedMatch.listEntryRef,
    /* The entry the seed just read from the screening, as the review sends the one it drew (leftovers pass). */
    listEntryHash: declinedMatch.listEntryHash,
    decision: 'partial',
    reason: 'Demo reason: the name is close and the date of birth could not be compared.',
    dealId: declined,
  })
  tick()
  await assessPartyRisk(as('officer'), { partyId: declinedBuyer.partyId, dealId: declined, observations: [{ code: 'unusual_urgency_or_funding_pattern' }] })
  at(5, 3)
  await flagSuspicion(as('officer'), { reportType: 'STR', dealId: declined, partyId: declinedBuyer.partyId, reason: 'Demo grounds: the buyer pressed to complete before the checks were finished.' })
  tick()
  await recordDecision(as('officer'), { subjectType: 'deal', subjectId: declined, decision: 'decline', reason: 'Demo reason: declined after review by the officer.' })

  /* 3. Marina Gate 2, unit 1804: a company buyer, two traced owners, one possible match waiting. */
  at(4, 6)
  const marinaGate = await startDeal({ agent: 'agent', community: 'Marina Gate 2', unit: '1804', priceAed: 3_450_000, reference: 'DEMO-TITLE-1804' })
  const holdings = await invite('agent', marinaGate, { side: 'buyer', kind: 'company', name: 'Demo Holdings Ltd' })
  await identityThroughLink(holdings.token, holdings.partyId)
  const owners: Array<{ partyId: string; token: string }> = []
  for (const owner of [
    { name: 'Victor Demo Petrov', percent: 60 },
    { name: 'Amira Demo Saleh', percent: 40 },
  ]) {
    tick()
    const added = await addOwner(await viaLink(holdings.token), {
      parentPartyId: holdings.partyId,
      dealId: marinaGate,
      kind: 'individual',
      displayName: owner.name,
      role: 'shareholder',
      ownershipPercent: owner.percent,
      controlBasis: 'shares',
      residenceCountry: 'AE',
      nationalityCountry: 'AE',
    })
    if (added.ownerLink === null) throw new Error('The seed expected a link for an owner')
    owners.push({ partyId: added.owner.id, token: added.ownerLink.token })
  }
  await fundsThroughLink(holdings.token, holdings.partyId, marinaGate, 'business_income')
  await submitThroughLink(holdings.token)
  at(4, 2)
  for (const owner of owners) {
    await identityThroughLink(owner.token, owner.partyId)
    await submitThroughLink(owner.token)
  }
  const marinaSeller = await completeIndividual('agent', marinaGate, { side: 'seller', kind: 'individual', name: 'Demo Seller' })
  tick()
  for (const partyId of [holdings.partyId, ...owners.map((owner) => owner.partyId)]) {
    tick()
    await runScreening(as('agent'), { partyId })
  }
  at(3, 22)
  await verifySourceOfFunds(as('officer'), { sourceOfFundsId: marinaSeller.fundsId, note: 'Demo note: the title record agrees with the seller.' })
  tick()
  await assessPartyRisk(as('officer'), { partyId: marinaSeller.partyId, dealId: marinaGate, onboardingChannel: 'face_to_face' })
  tick()
  await assessPartyRisk(as('officer'), { partyId: holdings.partyId, dealId: marinaGate })

  /* 4. Creek Vista, unit 702: AED 60,000 of the price paid in cash. The engine calls for a report and a draft appears. */
  at(3, 5)
  const creekVista = await startDeal({ agent: 'agent', community: 'Creek Vista', unit: '702', priceAed: 1_850_000, reference: 'DEMO-TITLE-0702' })
  const creekBuyer = await completeIndividual('agent', creekVista, { side: 'buyer', kind: 'individual', name: 'Demo Buyer Rahman' }, true)
  tick()
  await recordPayment(as('agent'), { dealId: creekVista, payerPartyId: creekBuyer.partyId, method: 'bank_transfer', amountAed: 1_790_000, paidOn: dubaiDate(current) })
  tick()
  await recordPayment(as('agent'), { dealId: creekVista, payerPartyId: creekBuyer.partyId, method: 'cash', amountAed: 60_000, paidOn: dubaiDate(current) })
  at(2, 6)
  await verifySourceOfFunds(as('officer'), { sourceOfFundsId: creekBuyer.fundsId, note: 'Demo note: the bank statement covers the transfer.' })
  tick()
  await assessPartyRisk(as('officer'), { partyId: creekBuyer.partyId, dealId: creekVista, onboardingChannel: 'face_to_face' })
  tick()
  /* The officer clears the buyer as a person; the deal itself stays with compliance. A buyer file is issued only about a cleared buyer. */
  await recordDecision(as('officer'), { subjectType: 'party', subjectId: creekBuyer.partyId, decision: 'proceed', reason: 'Demo reason: identity, funds and screening complete for this buyer.' })
  tick()
  const creekFile = await issueBuyerFile(as('officer'), { dealId: creekVista, partyId: creekBuyer.partyId })
  tick()
  await shareBuyerFile(as('officer'), { fileId: creekFile.file.id, toOrgId: DEMO_ORGS.developments.id })

  /* 5. A buyer rated high, waiting for the officer. "Proceed" is blocked until an enhanced check is recorded. */
  at(2, 4)
  const highRisk = await startDeal({ agent: 'agent', community: 'Sunset Demo Residences', unit: '905', priceAed: 7_900_000, reference: 'DEMO-TITLE-0905' })
  const highRiskBuyer = await completeIndividual('agent', highRisk, { side: 'buyer', kind: 'individual', name: 'Demo Buyer Novak', residence: 'SG', nationality: 'SG' })
  at(1, 20)
  await verifySourceOfFunds(as('officer'), { sourceOfFundsId: highRiskBuyer.fundsId, note: 'Demo note: documents received, questions remain.' })
  tick()
  await assessPartyRisk(as('officer'), {
    partyId: highRiskBuyer.partyId,
    dealId: highRisk,
    onboardingChannel: 'non_face_to_face',
    observations: [{ code: 'financial_profile_mismatch' }, { code: 'funds_not_traceable' }],
  })

  /* Demo Estates: a second brokerage, to prove that nothing crosses between organisations. */
  at(1, 2)
  const estatesAgent = (): Ctx => asUser('user-demo-estates-agent')
  const { deal: estatesDeal } = await createDeal(estatesAgent(), {
    type: 'sale',
    emirate: 'Dubai',
    community: 'Demo Bay',
    unit: '5',
    permitOrTitleReference: 'DEMO-TITLE-0005',
    tenure: 'freehold',
    priceAed: 640_000,
  })
  tick()
  const { party: estatesBuyer } = await addParty(estatesAgent(), { dealId: estatesDeal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Estates', residenceCountry: 'AE', nationalityCountry: 'AE' })
  tick()
  await recordPayment(estatesAgent(), { dealId: estatesDeal.id, payerPartyId: estatesBuyer.id, method: 'cash', amountAed: 80_000, paidOn: dubaiDate(current) })

  /* 6. Palm Court, unit 310: the buyer has started, and the provider's screening returned a possible match. */
  at(0, 9)
  const palmCourt = await startDeal({ agent: 'agent-2', community: 'Palm Court', unit: '310', priceAed: 1_250_000, reference: 'DEMO-TITLE-0310' })
  const palmBuyer = await invite('agent-2', palmCourt, { side: 'buyer', kind: 'individual', name: 'Demo Buyer Lin' }, 24 * 14)
  options.gateways.outcomes.set(palmBuyer.partyId, 'partial_match')
  await identityThroughLink(palmBuyer.token, palmBuyer.partyId)
  tick()
  await runScreening(as('agent-2'), { partyId: palmBuyer.partyId })

  /* 7. Harbour Row, unit 12: the identity check did not pass. */
  at(0, 5)
  const harbourRow = await startDeal({ agent: 'agent-2', community: 'Harbour Row', unit: '12', priceAed: 980_000, reference: 'DEMO-TITLE-0012' })
  const harbourBuyer = await invite('agent-2', harbourRow, { side: 'buyer', kind: 'individual', name: 'Demo Buyer Okafor' })
  options.gateways.outcomes.set(harbourBuyer.partyId, 'fail')
  await identityThroughLink(harbourBuyer.token, harbourBuyer.partyId)

  /* The reuse demo (off by default): the buyer from deal 1 at Demo Realty buys again through Demo Estates. */
  let reuse: SeedResult['reuse']
  if (options.reuseDemo ?? process.env['IDENTLAYER_SEED_REUSE_DEMO'] === '1') {
    at(0, 3)
    const passed = (await store.verifications.list(DEMO_ORGS.realty.id, { partyId: clearedBuyer.partyId })).find((row) => row.status === 'completed' && row.reviewAnswer === 'GREEN')
    if (!passed) throw new Error('The seed expected a passed identity check for the reuse demo')
    const { deal: againDeal } = await createDeal(estatesAgent(), {
      type: 'sale',
      emirate: 'Dubai',
      community: 'Demo Bay',
      unit: '9',
      permitOrTitleReference: 'DEMO-TITLE-0009',
      tenure: 'freehold',
      priceAed: 1_450_000,
    })
    tick()
    const { party: again } = await addParty(estatesAgent(), { dealId: againDeal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Haddad', residenceCountry: 'AE', nationalityCountry: 'AE' })
    tick()
    const link = await issuePartyLink(estatesAgent(), { partyId: again.id, dealId: againDeal.id, ttlHours: 24 * 14 })
    options.gateways.reuse.register({ sourceOrgId: DEMO_ORGS.realty.id, sourcePartyId: clearedBuyer.partyId, verifiedAt: passed.createdAt, alsoHeldBy: [{ orgId: DEMO_ORGS.estates.id, partyId: again.id }] })
    reuse = { token: link.token, url: link.url, partyId: again.id, dealId: againDeal.id, sourcePartyId: clearedBuyer.partyId }
  }

  /* The desk demo (off by default): the managed officer assists at Demo Realty without being its named officer. */
  if (options.deskDemo ?? process.env['IDENTLAYER_SEED_DESK_DEMO'] === '1') {
    tick()
    const assisting = await store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: DEMO_ORGS.realty.id, userId: 'user-demo-managed-officer', namedAsOfficer: false, clientPlan: 'self_serve' })
    await systemEvent(DEMO_ORGS.realty.id, 'managed_assignment', assisting.id, 'managed_assignment.added', 'Managed officer assigned to assist', { namedAsOfficer: false })
    /* The Demo Estates buyer takes their own steps through a link and uploads a statement, so the desk's read of an uploaded document runs end to end (e2e/desk.spec.ts). */
    tick()
    const estatesLink = await issuePartyLink(estatesAgent(), { partyId: estatesBuyer.id, dealId: estatesDeal.id, ttlHours: 24 * 14 })
    await identityThroughLink(estatesLink.token, estatesBuyer.id)
    await fundsThroughLink(estatesLink.token, estatesBuyer.id, estatesDeal.id, 'savings')
    /* They submit, and their agent runs the screening, so the desk shows a screened buyer. */
    await submitThroughLink(estatesLink.token)
    tick()
    await runScreening(estatesAgent(), { partyId: estatesBuyer.id })
  }

  /* The owner link demo (off by default): a company buyer names an owner who has not taken their steps yet. */
  let ownerLink: SeedResult['ownerLink']
  if (options.ownerLinkDemo ?? process.env['IDENTLAYER_SEED_OWNER_LINK_DEMO'] === '1') {
    at(0, 5)
    const lagoonDeal = await startDeal({ agent: 'agent', community: 'Demo Lagoon Walk', unit: '305', priceAed: 2_250_000, reference: 'DEMO-TITLE-0305' })
    const lagoon = await invite('agent', lagoonDeal, { side: 'buyer', kind: 'company', name: 'Demo Lagoon Holdings Ltd' })
    await identityThroughLink(lagoon.token, lagoon.partyId)
    tick()
    const added = await addOwner(await viaLink(lagoon.token), {
      parentPartyId: lagoon.partyId,
      dealId: lagoonDeal,
      kind: 'individual',
      displayName: 'Omar Demo Lagoon',
      role: 'shareholder',
      ownershipPercent: 100,
      controlBasis: 'shares',
      residenceCountry: 'AE',
      nationalityCountry: 'AE',
    })
    /*
     * The same at Demo Estates, whose named officer is the desk's managed officer, so the desk's
     * client console shows the owner link panel too (surfaces pass, e2e/officer-deal.spec.ts).
     */
    tick()
    const { deal: deskDeal } = await createDeal(estatesAgent(), {
      type: 'sale',
      emirate: 'Dubai',
      community: 'Demo Lagoon Walk',
      unit: '306',
      permitOrTitleReference: 'DEMO-TITLE-0306',
      tenure: 'freehold',
      priceAed: 2_300_000,
    })
    tick()
    const { party: deskCompany } = await addParty(estatesAgent(), { dealId: deskDeal.id, side: 'buyer', kind: 'company', displayName: 'Demo Lagoon Estates Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' })
    tick()
    const deskLink = await issuePartyLink(estatesAgent(), { partyId: deskCompany.id, dealId: deskDeal.id, email: 'demo.lagoon.estates@example.test' })
    await identityThroughLink(deskLink.token, deskCompany.id)
    tick()
    const deskOwner = await addOwner(await viaLink(deskLink.token), {
      parentPartyId: deskCompany.id,
      dealId: deskDeal.id,
      kind: 'individual',
      displayName: 'Huda Demo Lagoon',
      role: 'shareholder',
      ownershipPercent: 100,
      controlBasis: 'shares',
      residenceCountry: 'AE',
      nationalityCountry: 'AE',
    })
    ownerLink = {
      dealId: lagoonDeal,
      companyPartyId: lagoon.partyId,
      ownerPartyId: added.owner.id,
      desk: { dealId: deskDeal.id, companyPartyId: deskCompany.id, ownerPartyId: deskOwner.owner.id },
    }
  }

  /* The operator queue demo (off by default): what a failed sign-up and a failed officer approval leave for the platform team. */
  if (options.operatorDemo ?? process.env['IDENTLAYER_SEED_OPERATOR_DEMO'] === '1') {
    at(0, 4)
    await system.recordOperatorTask({ kind: 'remove_account', orgId: null, userId: 'user-demo-left-after-sign-up', at: current, tries: UNDO_ATTEMPTS })
    tick()
    await system.recordOperatorTask({ kind: 'remove_membership', orgId: DEMO_ORGS.estates.id, userId: 'user-demo-estates-agent', at: current, tries: 0 })
    /*
     * Shares leftovers pass (11 December 2026): an officer approval letter a
     * failed upload left stored at Demo Estates, which no approval names, for
     * /admin/unclaimed-documents. Stored under the name onboarding gives one
     * (officerDocumentPrefix and the hash of its bytes); nothing else is written.
     */
    const letter = new TextEncoder().encode('%PDF-1.4\n% Demo officer approval letter left by a failed upload\n')
    await options.gateways.storage.put({ path: `uploads/${DEMO_ORGS.estates.id}/officer/${sha256Hex(letter)}.pdf`, bytes: letter, contentType: 'application/pdf' })
  }

  const dealer = await seedDealer()
  /* Demo Corporate Services and Demo Audit and Accounting (M13): the engagement workspace. */
  const engagements = await seedEngagementDemos({ store, base, tick, systemEvent })

  host.setNow(null)
  host.setIdSource(null)
  return {
    dealer,
    engagements,
    clock: clock.toISOString(),
    orgs: DEMO_ORGS,
    deals: { marinaGate, creekVista, palmCourt, harbourRow, cleared, declined, highRisk, estates: estatesDeal.id },
    parties: {
      demoHoldings: holdings.partyId,
      creekVistaBuyer: creekBuyer.partyId,
      palmCourtBuyer: palmBuyer.partyId,
      harbourRowBuyer: harbourBuyer.partyId,
      highRiskBuyer: highRiskBuyer.partyId,
    },
    openLink: { token: palmBuyer.token, url: palmBuyer.url, partyId: palmBuyer.partyId },
    ...(reuse !== undefined ? { reuse } : {}),
    ...(ownerLink !== undefined ? { ownerLink } : {}),
  }
}
