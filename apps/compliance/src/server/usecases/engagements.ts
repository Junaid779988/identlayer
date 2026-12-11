/**
 * The engagement workspace for staff (M13): corporate service providers and
 * accountants and auditors, one set of use-cases parameterised by the pack.
 *
 * No tipping off (brief, section 2 rule 3). Everything returned here is what
 * staff may already know: the engagement, the covered service and its rule,
 * the client and the owners they recorded, whether identity checks passed,
 * whether screening has run, and the three outcomes ("With compliance",
 * "Cleared", "Declined"). Screening results, matches, ratings, red flags,
 * decisions' reasons and reports are never read into these answers, so a
 * file with a red flag and a file without one read exactly the same.
 */
import { clientChecks, engagementControls, engagementOutcomeForStaff, engagementService, engagementServices, engagementStaffSpine, PARTY_LINK_ROLES, type EngagementOutcome, type EngagementStaffSpineKind, type PartyKind } from '@identlayer/core'
import { z } from 'zod'
import { savedName } from './_names'
import { emit, parse, requireUser, requireWriter, seesOfficerOnly, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { sourceView, type SourceView } from './_console'
import { clientOf, engagementFacts, engagementFor, engagementsVisible, ownersOf, partyCheckFacts, requireEngagementOrg, type IdentityFact } from './_engagement'
import { addOwner } from './addOwner'
import { actorNamer, type AgentActor } from './agentWork'
import { addParty } from './addParty'
import { applyVerificationResult } from './applyVerificationResult'
import { runScreening } from './runScreening'
import { IdentityNotStartedError, startVerification } from './startVerification'

export interface EngagementServiceView {
  id: string
  text: string
  source: SourceView
}

export interface EngagementWorkspaceView {
  packId: 'ae.csp' | 'ae.auditors'
  sector: 'iris' | 'rose'
  services: EngagementServiceView[]
  canWrite: boolean
  /** True for an officer or deputy: the rail shows the officer's pages. Says nothing about any file. */
  isOfficer: boolean
}

/** What every engagement page needs first: which pack, its covered services and who is asking. */
export async function engagementWorkspace(ctx: Ctx): Promise<EngagementWorkspaceView> {
  const user = requireUser(ctx)
  const { pack, packId } = await requireEngagementOrg(ctx)
  return {
    packId,
    sector: pack.colourToken === 'rose' ? 'rose' : 'iris',
    services: engagementServices(pack).map((service) => ({ id: service.id, text: service.text, source: sourceView(service.source) })),
    canWrite: user.role !== 'viewer',
    isOfficer: seesOfficerOnly(ctx) && (user.role === 'officer' || user.role === 'deputy_officer'),
  }
}

export interface StaffPartyView {
  partyId: string
  name: string
  kind: PartyKind
  identity: IdentityFact
  screened: boolean
}

export interface StaffOwnerView extends StaffPartyView {
  role: string
  ownershipPercent: number | null
  isNominee: boolean
  depth: number
}

export interface StaffEngagementCard {
  engagementId: string
  title: string
  reference: string | null
  serviceId: string
  createdAt: string
  outcome: EngagementOutcome
  client: { name: string; kind: PartyKind } | null
  checks: ReturnType<typeof clientChecks> | null
}

async function staffCard(ctx: Ctx, deal: Parameters<typeof engagementFacts>[0]): Promise<StaffEngagementCard> {
  const facts = engagementFacts(deal)
  const client = await clientOf(ctx, deal)
  let checks: StaffEngagementCard['checks'] = null
  if (client !== null) {
    const own = await partyCheckFacts(ctx, client.id)
    const owners = await Promise.all((await ownersOf(ctx, client.id)).map((owner) => partyCheckFacts(ctx, owner.party.id)))
    checks = clientChecks({ kind: client.kind, identity: own.identity, screened: own.screened, owners })
  }
  return {
    engagementId: facts.engagementId,
    title: facts.title,
    reference: facts.reference,
    serviceId: facts.serviceId,
    createdAt: facts.createdAt,
    outcome: engagementOutcomeForStaff(facts.status),
    client: client === null ? null : { name: client.displayName, kind: client.kind },
    checks,
  }
}

/** The engagements the person may see, newest first, with where each client's checks stand. */
export async function engagementsForStaff(ctx: Ctx) {
  requireUser(ctx)
  const { pack } = await requireEngagementOrg(ctx)
  const cards: StaffEngagementCard[] = []
  for (const deal of await engagementsVisible(ctx, pack)) cards.push(await staffCard(ctx, deal))
  return {
    engagements: cards,
    counts: {
      withCompliance: cards.filter((card) => card.outcome === 'with_compliance').length,
      checksOpen: cards.filter((card) => card.outcome === 'with_compliance' && card.checks?.readyForCompliance !== true).length,
      finished: cards.filter((card) => card.outcome !== 'with_compliance').length,
    },
  }
}

export const engagementInput = z.object({ engagementId: z.string().min(1) })
export type EngagementInput = z.input<typeof engagementInput>

export interface StaffEngagementView extends StaffEngagementCard {
  service: EngagementServiceView
  /** How many controls the pack sets for this service. Staff see the number and the rule, not the officer's confirmations. */
  controlsCount: number
  clientParty: StaffPartyView | null
  owners: StaffOwnerView[]
  canWrite: boolean
  /** The file spine (brief 6.7), staff-safe entries only (core engagementStaffSpine), newest first. */
  spine: StaffSpineEntry[]
}

/** One entry on the staff spine: a fixed kind the page words itself, never an event's stored summary. */
export interface StaffSpineEntry {
  id: string
  kind: EngagementStaffSpineKind
  outcome: 'cleared' | 'declined' | null
  at: string
  actor: AgentActor
  hash: string
}

/**
 * The staff spine of one engagement. The events are read as the person, so
 * the store already refuses officer-only events to staff (rule 3, enforced in
 * the data layer); core keeps the staff-safe kinds only, and the decision only
 * as the outcome the page shows. An officer is named as compliance, and a
 * check compliance started is not shown at all.
 */
async function staffSpine(ctx: Ctx, engagementId: string, partyIds: readonly string[], outcome: EngagementOutcome): Promise<StaffSpineEntry[]> {
  const events = await ctx.store.events.list(storeCaller(ctx), ctx.orgId)
  const name = await actorNamer(ctx)
  /* Compliance starting a check is left off the staff spine (core engagementStaffSpine, question 199). */
  const byCompliance = (actor: string): boolean => name(actor).kind === 'compliance'
  return engagementStaffSpine(events, { engagementId, partyIds, outcome, byCompliance }).map((entry) => ({ ...entry, actor: name(entry.actor) }))
}

/** One engagement as staff see it. */
export async function engagementForStaff(ctx: Ctx, input: EngagementInput): Promise<StaffEngagementView> {
  const user = requireUser(ctx)
  const data = parse(engagementInput, input)
  const { pack } = await requireEngagementOrg(ctx)
  const deal = await engagementFor(ctx, data.engagementId, pack)
  const card = await staffCard(ctx, deal)
  const service = engagementService(pack, card.serviceId)
  if (service === null) throw new UseCaseError('not_found', 'Not found')
  const client = await clientOf(ctx, deal)
  const clientParty: StaffPartyView | null = client === null ? null : { partyId: client.id, name: client.displayName, kind: client.kind, ...(await partyCheckFacts(ctx, client.id)) }
  const owners: StaffOwnerView[] = []
  if (client !== null) {
    for (const owner of await ownersOf(ctx, client.id)) {
      owners.push({
        partyId: owner.party.id,
        name: owner.party.displayName,
        kind: owner.party.kind,
        role: owner.role,
        ownershipPercent: owner.ownershipPercent,
        isNominee: owner.isNominee,
        depth: owner.depth,
        ...(await partyCheckFacts(ctx, owner.party.id)),
      })
    }
  }
  return {
    ...card,
    service: { id: service.id, text: service.text, source: sourceView(service.source) },
    controlsCount: engagementControls(pack, service.id).length,
    clientParty,
    owners,
    canWrite: user.role !== 'viewer',
    spine: await staffSpine(ctx, deal.id, [...(client === null ? [] : [client.id]), ...owners.map((owner) => owner.partyId)], card.outcome),
  }
}

const country = z.string().trim().length(2).toUpperCase().nullable().default(null)

export const openEngagementInput = z.object({
  /** The covered service: an activity id of the pack's scope rule. Anything else is refused. */
  serviceId: z.string().min(1),
  title: savedName(2, 160, 'title'),
  reference: z.string().trim().max(60).nullable().default(null),
  client: z.object({
    kind: z.enum(['individual', 'company', 'legal_arrangement']),
    displayName: z.string().trim().min(2).max(200),
    residenceCountry: country,
    nationalityCountry: country,
  }),
})
export type OpenEngagementInput = z.input<typeof openEngagementInput>

/**
 * "Open engagement": a staff member opens an engagement for one of the
 * pack's covered services and names the client. Only a covered service can
 * be chosen: the rules apply to those, and the pack cites the article that
 * lists them. Its status is `open` until a named officer records a decision.
 */
export async function openEngagement(ctx: Ctx, input: OpenEngagementInput) {
  const user = requireWriter(ctx)
  const data = parse(openEngagementInput, input)
  const { pack } = await requireEngagementOrg(ctx)
  const service = engagementService(pack, data.serviceId)
  if (service === null) throw new UseCaseError('invalid_input', 'Choose one of the covered services', ['serviceId'])
  /* The engagement, its client and their events are one write. */
  const { deal, party } = await ctx.system.atomically(async () => {
    const deal = await ctx.store.deals.insert(ctx.orgId, {
      sector: pack.id,
      type: 'purchase',
      emirate: null,
      community: data.title,
      unit: service.id,
      permitOrTitleReference: data.reference === '' ? null : data.reference,
      tenure: 'other',
      priceAed: null,
      status: 'open',
      agentUserId: user.userId,
    })
    await emit(ctx, { subjectType: 'deal', subjectId: deal.id, kind: 'engagement.opened', summary: 'Engagement opened', payload: { serviceId: service.id, scopeRuleId: service.scopeRuleId } })
    const { party } = await addParty(ctx, { dealId: deal.id, side: 'buyer', ...data.client })
    return { deal, party }
  })
  return { engagementId: deal.id, clientPartyId: party.id }
}

export const addEngagementOwnerInput = z.object({
  engagementId: z.string().min(1),
  /** The company or arrangement the owner sits under: the client, or an owner already recorded beneath it. */
  parentPartyId: z.string().min(1),
  kind: z.enum(['individual', 'company', 'legal_arrangement']),
  displayName: z.string().trim().min(2).max(200),
  /* The parties of a trust (trustee, settlor, beneficiary, protector) only beneath a trust: addOwner refuses them elsewhere (trusts pass). */
  role: z.enum(PARTY_LINK_ROLES).default('owner'),
  ownershipPercent: z.number().gt(0).max(100).nullable().default(null),
  isNominee: z.boolean().default(false),
  residenceCountry: country,
  nationalityCountry: country,
})
export type AddEngagementOwnerInput = z.input<typeof addEngagementOwnerInput>

/** "Add owner": someone who owns or controls the client, one layer at a time. Only beneath the client of this engagement. */
export async function addEngagementOwner(ctx: Ctx, input: AddEngagementOwnerInput) {
  requireWriter(ctx)
  const data = parse(addEngagementOwnerInput, input)
  const { pack } = await requireEngagementOrg(ctx)
  const deal = await engagementFor(ctx, data.engagementId, pack)
  const client = await clientOf(ctx, deal)
  if (client === null) throw new UseCaseError('not_found', 'Not found')
  const beneath = data.parentPartyId === client.id || (await ownersOf(ctx, client.id)).some((owner) => owner.party.id === data.parentPartyId)
  if (!beneath) throw new UseCaseError('not_found', 'Not found')
  const { owner } = await addOwner(ctx, {
    parentPartyId: data.parentPartyId,
    dealId: deal.id,
    kind: data.kind,
    displayName: data.displayName,
    role: data.role,
    ownershipPercent: data.ownershipPercent,
    controlBasis: data.ownershipPercent !== null ? 'shares' : data.role === 'director' ? 'other_control' : null,
    isNominee: data.isNominee,
    residenceCountry: data.residenceCountry,
    nationalityCountry: data.nationalityCountry,
  })
  /* addOwner issues the person their own link; the token is not passed on from here. Staff check owners from the engagement. */
  return { ownerPartyId: owner.id }
}

export const checkEngagementPartyInput = z.object({
  engagementId: z.string().min(1),
  /** The client or an owner recorded beneath it. */
  partyId: z.string().min(1),
})
export type CheckEngagementPartyInput = z.input<typeof checkEngagementPartyInput>

/**
 * "Run checks": the identity check and screening, for the client or one of
 * its owners. The identity check starts with the provider; with the local
 * simulator its result is fetched at once. Screening runs on the lists in
 * use. The answer is the same whatever screening finds: staff learn only
 * whether the identity check passed, which they would see anyway.
 * This records checks. It decides nothing about the client.
 */
export async function checkEngagementParty(ctx: Ctx, input: CheckEngagementPartyInput) {
  requireWriter(ctx)
  const data = parse(checkEngagementPartyInput, input)
  const { pack } = await requireEngagementOrg(ctx)
  const deal = await engagementFor(ctx, data.engagementId, pack)
  const client = await clientOf(ctx, deal)
  if (client === null) throw new UseCaseError('not_found', 'Not found')
  const onFile = data.partyId === client.id || (await ownersOf(ctx, client.id)).some((owner) => owner.party.id === data.partyId)
  if (!onFile) throw new UseCaseError('not_found', 'Not found')
  const before = await partyCheckFacts(ctx, data.partyId)
  /*
   * A check the provider cannot be sent (a company with no country Sumsub
   * accepts, startVerification, open question 377) is refused `blocked`
   * with its reason on the record. Our own screening needs no country, so it
   * still runs before the refusal is passed on; the answer is the same
   * whatever screening finds (sumsub pass review, 11 December 2026).
   */
  let identityRefused: IdentityNotStartedError | null = null
  if (before.identity !== 'passed') {
    try {
      const started = await startVerification(ctx, { partyId: data.partyId })
      if (ctx.gateways.identity.simulated) await applyVerificationResult(ctx, { verificationId: started.verificationId })
    } catch (error) {
      if (!(error instanceof IdentityNotStartedError)) throw error
      identityRefused = error
    }
  }
  await runScreening(ctx, { partyId: data.partyId })
  if (identityRefused !== null) throw identityRefused
  const after = await partyCheckFacts(ctx, data.partyId)
  return { identity: after.identity, screened: true as const }
}
