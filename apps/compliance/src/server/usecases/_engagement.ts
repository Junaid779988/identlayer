/**
 * Shared by the engagement workspace use-cases (M13): the gate, and the one
 * place that knows how an engagement is kept.
 *
 * One workspace serves corporate service providers (ae.csp) and accountants
 * and auditors (ae.auditors). Everything that differs is read from the pack.
 *
 * An engagement is a deal row whose `sector` is the pack id, until the schema
 * has a table for one (docs/OPEN_QUESTIONS.md, question 88):
 *  - `unit` holds the covered service, as the activity id of the pack's
 *    scope rule (for example `formation_agent`);
 *  - `community` holds the engagement's title, in the staff member's words;
 *  - `permitOrTitleReference` holds the firm's own reference, or null;
 *  - the client is on the deal as its `buyer`;
 *  - `type: 'purchase'` and `tenure: 'other'` fill columns the engine reads
 *    only for real estate triggers, which these packs do not have;
 *  - `emirate` and `priceAed` are not used.
 */
import {
  engagementService,
  getSectorPack,
  isEngagementPackId,
  linkIdentityState,
  type DealRow,
  type EngagementPackId,
  type PartyRow,
  type SectorPack,
} from '@identlayer/core'
import { workspaceOpenFor } from '../../config/availability'
import { dealFor, notFound, organisation, UseCaseError, type Ctx } from './_ctx'

/**
 * The organisation in hand works in the engagement workspace: its sector
 * pack is ae.csp or ae.auditors, and the availability list lets it in (a demo
 * organisation, while neither sector is open to customers). Anything else is
 * refused the same way, so the answer says nothing about the organisation.
 */
export async function requireEngagementOrg(ctx: Ctx): Promise<{ pack: SectorPack; packId: EngagementPackId }> {
  const org = await organisation(ctx)
  const id = org.sectorPackIds[0]
  if (!isEngagementPackId(id) || !workspaceOpenFor(id, org.id)) {
    throw new UseCaseError('not_configured', 'The engagement workspace is not open for this organisation')
  }
  const pack = getSectorPack(id)
  if (pack.status !== 'built') throw new UseCaseError('not_configured', 'This sector pack is not built')
  return { pack, packId: id }
}

export interface EngagementFacts {
  engagementId: string
  title: string
  reference: string | null
  serviceId: string
  status: string
  createdAt: string
  staffUserId: string | null
}

export function engagementFacts(deal: DealRow): EngagementFacts {
  return {
    engagementId: deal.id,
    title: deal.community ?? '',
    reference: deal.permitOrTitleReference,
    serviceId: deal.unit ?? '',
    status: deal.status,
    createdAt: deal.createdAt,
    staffUserId: deal.agentUserId,
  }
}

/** The engagement, when the person may see it and it belongs to this workspace. An agent sees their own only. Anything else is `not_found`. */
export async function engagementFor(ctx: Ctx, engagementId: string, pack: SectorPack): Promise<DealRow> {
  const deal = await dealFor(ctx, engagementId)
  if (deal.sector !== pack.id || engagementService(pack, deal.unit ?? '') === null) throw notFound()
  return deal
}

/** The engagements of the organisation in hand that the person may see. */
export async function engagementsVisible(ctx: Ctx, pack: SectorPack): Promise<DealRow[]> {
  const actor = ctx.caller
  const where = actor.kind === 'user' && actor.role === 'agent' ? { sector: pack.id, agentUserId: actor.userId } : { sector: pack.id }
  const rows = await ctx.store.deals.list(ctx.orgId, where)
  return rows.filter((deal) => engagementService(pack, deal.unit ?? '') !== null).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

/** The client on the engagement: the party on the deal. Null when none was added. */
export async function clientOf(ctx: Ctx, deal: DealRow): Promise<PartyRow | null> {
  const [onDeal] = await ctx.store.dealParties.list(ctx.orgId, { dealId: deal.id })
  if (onDeal === undefined) return null
  return ctx.store.parties.get(ctx.orgId, onDeal.partyId)
}

export interface OwnerRow {
  party: PartyRow
  parentPartyId: string
  role: string
  ownershipPercent: number | null
  isNominee: boolean
  depth: number
}

/** Everyone recorded beneath the client, layer by layer, in the order they were recorded. */
export async function ownersOf(ctx: Ctx, clientId: string): Promise<OwnerRow[]> {
  const links = (await ctx.store.partyLinks.list(ctx.orgId)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
  const out: OwnerRow[] = []
  const seen = new Set<string>([clientId])
  const visit = async (parentId: string, depth: number): Promise<void> => {
    for (const link of links) {
      if (link.parentPartyId !== parentId || seen.has(link.childPartyId)) continue
      seen.add(link.childPartyId)
      const party = await ctx.store.parties.get(ctx.orgId, link.childPartyId)
      if (party === null) continue
      out.push({ party, parentPartyId: parentId, role: link.role, ownershipPercent: link.ownershipPercent, isNominee: link.isNominee, depth })
      await visit(party.id, depth + 1)
    }
  }
  await visit(clientId, 1)
  return out
}

export type IdentityFact = 'not_started' | 'pending' | 'passed' | 'failed'

/** What staff may know of one party's checks: whether identity passed, and whether screening has run. Never what screening found. */
export async function partyCheckFacts(ctx: Ctx, partyId: string): Promise<{ identity: IdentityFact; screened: boolean }> {
  const state = linkIdentityState(await ctx.store.verifications.list(ctx.orgId, { partyId }))
  const identity: IdentityFact = state === 'passed' ? 'passed' : state === 'open' ? 'not_started' : state === 'pending' ? 'pending' : 'failed'
  const screened = (await ctx.store.screenings.list(ctx.orgId, { partyId })).length > 0
  return { identity, screened }
}
