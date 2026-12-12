import {
  arrangementToDeclare,
  canSubmitLink,
  isArrangementRole,
  linkFlowSteps,
  linkStepDone,
  linkIdentityState,
  nextLinkStep,
  ownerLinkProgress,
  ownershipToDeclare,
  type LinkFlowRole,
  type OwnerLinkFacts,
  type LinkFlowStepId,
  type LinkIdentityState,
  type ArrangementRole,
  type OwnershipNeed,
  type PartyRow,
  type SectorPack,
} from '@identlayer/core'
import { notPermitted, packFor, UseCaseError, type Ctx } from './_ctx'
import { partyGraph } from './_facts'

/** How far someone named as an owner has got with their own link. Never more than this: no result, no decision. */
export type OwnerProgress = 'waiting' | 'started' | 'sent'

export interface LinkFlowOwner {
  partyId: string
  displayName: string
  kind: PartyRow['kind']
  /** Null for the person who runs the company, who is named without a stake. */
  ownershipPercent: number | null
  basis: 'shares' | 'managing_official'
  /** Beneath a trust: who they are in it (trusts pass). Null beneath a company. */
  arrangementRole: ArrangementRole | null
  /** Null for a company: it gets no link of its own, its owners are added beneath it. */
  progress: OwnerProgress | null
}

export interface LinkFlowEntity {
  partyId: string
  displayName: string
  /** True for the company the link is for. False for a company that owns part of it. */
  isCustomer: boolean
  /** The party's kind: a trust (`legal_arrangement`) lists its parties by role, not owners with a share. */
  kind: PartyRow['kind']
  /** For a trust: its class of beneficiaries, once recorded. Null otherwise. */
  beneficiaryClass: string | null
  /** The shares listed so far, added up. */
  listedPercent: number
  owners: LinkFlowOwner[]
}

export interface LinkFlowNeed {
  /** `role_missing`: a trust has nobody recorded in `role`, which the pack requires (arrangement_parties, ER-058). */
  kind: OwnershipNeed['kind'] | 'role_missing'
  /** For `role_missing` only. */
  role: ArrangementRole | null
  entityId: string
  entityName: string
  /** For `stake_unrecorded`: how much of the company has no owner listed. */
  unlistedPercent: number | null
}

export interface LinkFlowSource {
  id: string
  sourceType: string
  amountAed: number | null
  description: string
  documents: number
}

export interface LinkFlowView {
  organisation: { name: string; accentColour: string | null }
  /** The countries are the holder's own, as recorded: the identity step lets them set or correct them (countries pass). */
  party: { id: string; kind: PartyRow['kind']; displayName: string; residenceCountry: string | null; nationalityCountry: string | null }
  role: LinkFlowRole
  /** For someone named beneath a trust or similar arrangement (role `owner`): true, so the link says "trust", not "company" (trusts pass). */
  namedInTrust: boolean
  steps: LinkFlowStepId[]
  /** The steps the person has nothing more to do on. */
  stepsDone: LinkFlowStepId[]
  /** The first step still open. `review` when everything before it is done. */
  next: LinkFlowStepId
  canSubmit: boolean
  consent: { given: boolean }
  identity: { state: LinkIdentityState; simulated: boolean }
  /** Null when the flow has no owners step. */
  owners: {
    /** From the sector pack's beneficial ownership check. Never a number written here. */
    thresholdPercent: number
    /** True when the pack lets a senior managing official stand in where nobody reaches the threshold. */
    managingOfficialAccepted: boolean
    /**
     * For a trust or similar arrangement: the roles the pack's
     * arrangement_parties check requires (ER-058), in its order, and those
     * it verifies when recorded. Null for a company.
     */
    arrangement: { requiredRoles: ArrangementRole[]; optionalRoles: ArrangementRole[] } | null
    complete: boolean
    entities: LinkFlowEntity[]
    needs: LinkFlowNeed[]
    notes: LinkFlowNeed[]
  } | null
  /** Null when the flow has no source of funds step. */
  funds: { sources: LinkFlowSource[] } | null
}

/** What the pack asks of this kind of party, as the flow needs it. */
export function linkFlowRules(pack: SectorPack, kind: PartyRow['kind']) {
  const checks = pack.requiredChecks[kind]
  const ownership = checks.find((check) => check.spec.kind === 'beneficial_ownership')
  return {
    thresholdPercent: ownership?.spec.kind === 'beneficial_ownership' && kind !== 'individual' ? ownership.spec.thresholdPercent : null,
    managingOfficialAccepted: checks.some((check) => check.spec.kind === 'senior_managing_official'),
    fundsRequired: checks.some((check) => check.spec.kind === 'source_of_funds' && check.appliesWhen === 'always'),
    arrangement: arrangementSpec(checks),
  }
}

function arrangementSpec(checks: SectorPack['requiredChecks'][PartyRow['kind']]): { requiredRoles: ArrangementRole[]; optionalRoles: ArrangementRole[] } | null {
  const check = checks.find((item) => item.spec.kind === 'arrangement_parties')
  if (check?.spec.kind !== 'arrangement_parties') return null
  return { requiredRoles: [...check.spec.requiredRoles], optionalRoles: [...check.spec.verifiedIfRecorded] }
}

/**
 * The customer or the seller, from the deal side on the link; someone a
 * company named through its own link is an owner (core LinkFlowRole). The
 * deal side `buyer` is sent as `customer`, the word every sector shares: the
 * link page's payload carried "buyer" to a dealer's customer and a provider's
 * client (country limits pass). The deal side itself is unchanged in the
 * data and in the public API (`side`, src/server/api/openapi.ts).
 */
export async function linkFlowRole(ctx: Ctx, partyId: string, dealId: string | null): Promise<LinkFlowRole> {
  const onDeals = await ctx.store.dealParties.list(ctx.orgId, { partyId })
  const row = onDeals.find((item) => item.dealId === dealId) ?? (dealId === null ? onDeals[0] : undefined)
  if (row !== undefined) return row.side === 'seller' ? 'seller' : 'customer'
  const above = await ctx.store.partyLinks.list(ctx.orgId, { childPartyId: partyId })
  return above.length > 0 ? 'owner' : 'customer'
}

/**
 * What an owner did with their own link: sent their details, agreed, or
 * started an identity check. Never their status, which an officer's decision
 * or a hold writes: an owner an officer declined before they sent anything
 * must not read as "sent" (core linkStatus.ts).
 */
export async function ownerLinkFacts(ctx: Ctx, partyId: string): Promise<OwnerLinkFacts> {
  const links = await ctx.store.links.list(ctx.orgId, { partyId })
  return {
    sent: links.some((link) => link.usedAt !== null),
    consentGiven: await ctx.system.consentRecorded(ctx.orgId, partyId, 'checks'),
    identityStarted: (await ctx.store.verifications.list(ctx.orgId, { partyId })).length > 0,
  }
}

/**
 * Everything the link flow shows its holder, and where they should resume.
 *
 * Built from the holder's own party and the owners recorded beneath it, and
 * from nothing else: no other party on the deal, no deal details, no
 * screening result, no risk rating, no decision, and no status beyond how
 * far each owner has got with their own link. The store a link holder gets
 * could list more (it is scoped to the organisation), so this function reads
 * only by the party on the link and what partyGraph() finds under it.
 */
export async function linkFlowView(ctx: Ctx): Promise<LinkFlowView> {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const party = await ctx.store.parties.get(ctx.orgId, ctx.caller.partyId)
  if (party === null) throw notPermitted()
  const org = await ctx.system.publicOrganisation(ctx.orgId)
  const pack = await packFor(ctx)
  const rules = linkFlowRules(pack, party.kind)
  const role = await linkFlowRole(ctx, party.id, ctx.caller.dealId)
  const steps = linkFlowSteps({ role, ownershipRequired: rules.thresholdPercent !== null, fundsRequired: rules.fundsRequired })
  let namedInTrust = false
  if (role === 'owner') {
    for (const above of await ctx.store.partyLinks.list(ctx.orgId, { childPartyId: party.id })) {
      if ((await ctx.store.parties.get(ctx.orgId, above.parentPartyId))?.kind === 'legal_arrangement') namedInTrust = true
    }
  }

  const verifications = await ctx.store.verifications.list(ctx.orgId, { partyId: party.id })
  const identity = linkIdentityState(verifications)

  let owners: LinkFlowView['owners'] = null
  if (steps.includes('owners') && rules.thresholdPercent !== null) {
    const graph = await partyGraph(ctx, party.id)
    const declared = ownershipToDeclare(graph, rules.thresholdPercent, { managingOfficialAccepted: rules.managingOfficialAccepted })
    const names = new Map(graph.parties.map((node) => [node.id, node.displayName ?? '']))
    const kinds = new Map(graph.parties.map((node) => [node.id, node.kind]))
    const progressOf = new Map<string, OwnerProgress>()
    for (const node of graph.parties) {
      if (node.id === party.id || node.kind !== 'individual') continue
      progressOf.set(node.id, ownerLinkProgress(await ownerLinkFacts(ctx, node.id)))
    }
    const entityIds = [party.id, ...graph.parties.filter((node) => node.id !== party.id && node.kind !== 'individual').map((node) => node.id)]
    const classes = new Map<string, string | null>()
    for (const entityId of entityIds) {
      if (kinds.get(entityId) !== 'legal_arrangement') continue
      const row = entityId === party.id ? party : await ctx.store.parties.get(ctx.orgId, entityId)
      classes.set(entityId, row?.beneficiaryClass ?? null)
    }
    const entities = entityIds.map((entityId): LinkFlowEntity => {
      const links = graph.links.filter((link) => link.entityId === entityId)
      return {
        partyId: entityId,
        displayName: names.get(entityId) ?? '',
        isCustomer: entityId === party.id,
        kind: kinds.get(entityId) ?? 'company',
        beneficiaryClass: classes.get(entityId) ?? null,
        listedPercent: links.reduce((sum, link) => sum + (link.controlBasis === 'senior_managing_official' ? 0 : (link.ownershipPercent ?? 0)), 0),
        owners: links.map((link) => {
          const kind = kinds.get(link.holderId) ?? 'individual'
          const official = link.controlBasis === 'senior_managing_official'
          return {
            partyId: link.holderId,
            displayName: names.get(link.holderId) ?? '',
            kind,
            ownershipPercent: official ? null : (link.ownershipPercent ?? null),
            basis: official ? 'managing_official' : 'shares',
            arrangementRole: isArrangementRole(link.role) ? link.role : null,
            progress: kind === 'individual' ? (progressOf.get(link.holderId) ?? 'waiting') : null,
          }
        }),
      }
    })
    const need = (item: OwnershipNeed): LinkFlowNeed => ({
      kind: item.kind,
      role: null,
      entityId: item.entityId,
      entityName: names.get(item.entityId) ?? '',
      unlistedPercent: item.kind === 'stake_unrecorded' ? item.unrecordedPercent : null,
    })
    /*
     * A trust in the tree (the customer, or a trust recorded beneath it) is
     * asked for each role its own pack check requires (core
     * arrangementToDeclare). Its parties are traced as control, so the
     * ownership trace's "no owners" for it says the same thing again and is
     * left out.
     */
    const arrangementNeeds: LinkFlowNeed[] = []
    const trustIds = entityIds.filter((entityId) => kinds.get(entityId) === 'legal_arrangement')
    for (const trustId of trustIds) {
      const spec = arrangementSpec(pack.requiredChecks.legal_arrangement)
      if (spec === null) continue
      const sub = { ...graph, rootId: trustId }
      for (const role of arrangementToDeclare(sub, spec.requiredRoles).missingRoles) {
        arrangementNeeds.push({ kind: 'role_missing', role, entityId: trustId, entityName: names.get(trustId) ?? '', unlistedPercent: null })
      }
    }
    const trustSet = new Set(trustIds)
    const blocking = [...arrangementNeeds, ...declared.blocking.filter((item) => !(item.kind === 'owners_missing' && trustSet.has(item.entityId))).map(need)]
    owners = {
      thresholdPercent: rules.thresholdPercent,
      managingOfficialAccepted: rules.managingOfficialAccepted,
      arrangement: rules.arrangement,
      complete: blocking.length === 0,
      entities,
      needs: blocking,
      notes: declared.notes.map(need),
    }
  }

  let funds: LinkFlowView['funds'] = null
  if (steps.includes('funds')) {
    const rows = await ctx.store.sourceOfFunds.list(ctx.orgId, { partyId: party.id })
    funds = {
      sources: rows
        .filter((row) => row.kind === 'funds')
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
        .map((row) => ({ id: row.id, sourceType: row.sourceType, amountAed: row.amountAed ?? null, description: row.description, documents: row.documentPaths.length })),
    }
  }

  /* Consent is the recorded consent itself. The party's status can move on without the person (an officer's decision), and that is not agreement. */
  const progress = {
    consent: await ctx.system.consentRecorded(ctx.orgId, party.id, 'checks'),
    identity,
    ownersComplete: owners?.complete ?? true,
    fundsDeclared: funds?.sources.length ?? 0,
  }
  return {
    organisation: { name: org?.name ?? '', accentColour: org?.accentColour ?? null },
    party: { id: party.id, kind: party.kind, displayName: party.displayName, residenceCountry: party.residenceCountry ?? null, nationalityCountry: party.nationalityCountry ?? null },
    role,
    namedInTrust,
    steps,
    stepsDone: steps.filter((step) => linkStepDone(step, progress)),
    next: nextLinkStep(steps, progress),
    canSubmit: canSubmitLink(steps, progress),
    consent: { given: progress.consent },
    identity: { state: identity, simulated: ctx.gateways.identity.simulated },
    owners,
    funds,
  }
}

/**
 * Refuse anything beyond the consent step until the link holder has agreed.
 * The screens never offer it earlier, but a server action is a public
 * endpoint, so the rule lives here.
 */
export function requireLinkConsent(view: LinkFlowView): void {
  if (!view.consent.given) throw new UseCaseError('blocked', 'Agree to the checks first', ['consent'])
}

/**
 * The link holder's organisation's sector pack, for the words and colour the
 * link page shows (sector pass): a dealer's customer must not read "your
 * broker" or "a property sale". The pack id only, nothing else of the
 * organisation.
 */
export async function linkSectorOf(ctx: Ctx): Promise<SectorPack['id']> {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  return (await packFor(ctx)).id
}
