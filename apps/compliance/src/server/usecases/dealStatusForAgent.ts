import { cddCompleteness, type DealRow } from '@identlayer/core'
import { z } from 'zod'
import { dealFor, packFor, parse, requireUser, type Ctx } from './_ctx'
import { identityFailed, identityPassed, partyGraph } from './_facts'

/** The only three things an agent is ever told about where a deal stands. */
export type AgentDealStatus = 'with_compliance' | 'cleared' | 'declined'

export type AgentStepState = 'done' | 'open' | 'try_again' | 'not_needed'

export interface AgentPartyProgress {
  partyId: string
  displayName: string
  side: 'buyer' | 'seller'
  kind: 'individual' | 'company' | 'legal_arrangement'
  /** The four parts of the progress ring. They show what the party has done, never what a check found. */
  steps: { identity: AgentStepState; owners: AgentStepState; sourceOfFunds: AgentStepState; screening: AgentStepState }
  stepsDone: number
  stepsTotal: number
}

export interface AgentDealView {
  dealId: string
  type: 'sale' | 'purchase'
  community: string | null
  unit: string | null
  priceAed: number | null
  status: AgentDealStatus
  parties: AgentPartyProgress[]
  createdAt: string
}

/**
 * The status comes from one thing only: the latest decision an officer
 * recorded on the deal. Reports, matches, risk and anything else in the
 * officer's view play no part, so nothing about them can show through.
 */
async function agentStatus(ctx: Ctx, deal: DealRow): Promise<AgentDealStatus> {
  const decisions = await ctx.store.decisions.list(ctx.orgId, { subjectType: 'deal', subjectId: deal.id })
  const latest = decisions.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]
  /* A hold decides nothing: the deal is still with compliance, and that is all anyone outside compliance is told. */
  if (latest === undefined || latest.decision === 'hold') return 'with_compliance'
  return latest.decision === 'proceed' || latest.decision === 'proceed_after_enhanced_checks' ? 'cleared' : 'declined'
}

export async function agentDealView(ctx: Ctx, deal: DealRow): Promise<AgentDealView> {
  const pack = await packFor(ctx)
  const parties: AgentPartyProgress[] = []
  for (const onDeal of await ctx.store.dealParties.list(ctx.orgId, { dealId: deal.id })) {
    const party = await ctx.store.parties.get(ctx.orgId, onDeal.partyId)
    if (party === null) continue
    const verifications = await ctx.store.verifications.list(ctx.orgId, { partyId: party.id })
    const funds = await ctx.store.sourceOfFunds.list(ctx.orgId, { partyId: party.id })
    const screenings = await ctx.store.screenings.list(ctx.orgId, { partyId: party.id })
    let owners: AgentStepState = 'not_needed'
    if (party.kind !== 'individual') {
      const ownership = cddCompleteness(await partyGraph(ctx, party.id), pack).ownership
      owners = ownership !== null && ownership.beneficialOwners.length > 0 && ownership.problems.length === 0 ? 'done' : 'open'
    }
    const steps = {
      identity: identityPassed(verifications) ? ('done' as const) : identityFailed(verifications) ? ('try_again' as const) : ('open' as const),
      owners,
      sourceOfFunds: funds.some((item) => item.kind === 'funds') ? ('done' as const) : ('open' as const),
      /* Done means "a screening was run", which the agent can know. What it found is not theirs to see. */
      screening: screenings.length > 0 ? ('done' as const) : ('open' as const),
    }
    const counted = Object.values(steps).filter((state) => state !== 'not_needed')
    parties.push({
      partyId: party.id,
      displayName: party.displayName,
      side: onDeal.side,
      kind: party.kind,
      steps,
      stepsDone: counted.filter((state) => state === 'done').length,
      stepsTotal: counted.length,
    })
  }
  return {
    dealId: deal.id,
    type: deal.type,
    community: deal.community,
    unit: deal.unit,
    priceAed: deal.priceAed,
    status: await agentStatus(ctx, deal),
    parties,
    createdAt: deal.createdAt,
  }
}

export const dealStatusForAgentInput = z.object({ dealId: z.string().min(1) })
export type DealStatusForAgentInput = z.input<typeof dealStatusForAgentInput>

/**
 * What an agent, or anyone else outside compliance, sees of one deal: "With
 * compliance", "Cleared" or "Declined", and each party's progress. It reads
 * only data such a person may see, so it is safe to call for any role.
 */
export async function dealStatusForAgent(ctx: Ctx, input: DealStatusForAgentInput): Promise<AgentDealView> {
  requireUser(ctx)
  const data = parse(dealStatusForAgentInput, input)
  return agentDealView(ctx, await dealFor(ctx, data.dealId))
}

/** The deals a person may see, newest first: an agent's own, or all of the organisation's for other roles. */
export async function dealsForAgent(ctx: Ctx): Promise<AgentDealView[]> {
  const user = requireUser(ctx)
  const deals = await ctx.store.deals.list(ctx.orgId, user.role === 'agent' ? { agentUserId: user.userId } : undefined)
  const views: AgentDealView[] = []
  for (const deal of deals.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))) views.push(await agentDealView(ctx, deal))
  return views
}
