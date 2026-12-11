import { latestOf, isReusedVerification, reusedIdentityOutstanding, type ReuseOutstanding } from '@identlayer/core'
import { mayPrepare, requireOfficerView } from './_console'
import { storeCaller, type Ctx } from './_ctx'
import { matchesFor, waitingMatches } from './_facts'
import { readReceipt, REUSE_WITHDRAWN_EVENT, reuseFlagOn } from './_reuse'

export interface ReusedIdentityItem {
  partyId: string
  name: string
  status: string
  deal: {
    dealId: string
    community: string | null
    unit: string | null
  } | null
  /** When the identity check passed, as the provider states it. The other brokerage is not named. */
  sourceVerifiedAt: string
  /** When this brokerage received it. */
  receivedAt: string
  shareReference: string
  simulated: boolean
  consentVersion: string
  documents: number
  /** When the person stopped future sharing, or null. What was received stays here. */
  withdrawnAt: string | null
  /** This brokerage's own work on the party. Nothing here came with the share. */
  own: {
    screenedAt: string | null
    openMatches: number
    rating: string | null
    decision: string | null
  }
  outstanding: ReuseOutstanding[]
}

export interface ReusedIdentitiesView {
  flagOn: boolean
  /** False for the owner, who reads the console and may not assess risk. */
  mayPrepare: boolean
  items: ReusedIdentityItem[]
}

/* Core latestOf: ties as the store appended them, the rule every latest-row reader uses (ratings pass). */
const latestAt = <T extends { createdAt: string }>(rows: readonly T[]): T | undefined => latestOf(rows)

/**
 * Parties of this brokerage whose identity came through a share, for its
 * officer: when it passed, when it arrived, under which consent, and what
 * this brokerage has done since (screening, matches, rating, decision).
 *
 * Everything is read from this brokerage's own record. Nothing is asked of
 * the brokerage that ran the check: its screening, match decisions, risk
 * rating, decisions and reports are never part of a share, so they cannot
 * appear here.
 */
export async function reusedIdentitiesForOfficer(ctx: Ctx): Promise<ReusedIdentitiesView> {
  /* Officers, deputies and the owner read, as on every console page; a managed officer only where assigned. */
  await requireOfficerView(ctx)
  const verifications = (await ctx.store.verifications.list(ctx.orgId)).filter(isReusedVerification)
  const byParty = new Map<string, (typeof verifications)[number]>()
  for (const row of verifications) {
    const current = byParty.get(row.partyId)
    if (current === undefined || row.createdAt > current.createdAt) byParty.set(row.partyId, row)
  }
  const deals = await ctx.store.deals.list(ctx.orgId)
  const onDeals = await ctx.store.dealParties.list(ctx.orgId)
  const decisions = await ctx.store.decisions.list(ctx.orgId)

  const items: ReusedIdentityItem[] = []
  for (const [partyId, row] of byParty) {
    const party = await ctx.store.parties.get(ctx.orgId, partyId)
    const receipt = await readReceipt(ctx, row)
    if (party === null || receipt === null) continue
    const dealIds = onDeals.filter((item) => item.partyId === partyId).map((item) => item.dealId)
    const deal = deals.find((item) => dealIds.includes(item.id)) ?? null
    const screenings = await ctx.store.screenings.list(ctx.orgId, { partyId })
    const matches = await matchesFor(ctx, [partyId])
    const assessments = await ctx.store.riskAssessments.list(ctx.orgId, {
      subjectId: partyId,
    })
    const decided = latestAt(decisions.filter((item) => (item.subjectType === 'party' && item.subjectId === partyId) || (item.subjectType === 'deal' && dealIds.includes(item.subjectId))))
    const withdrawals = await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { subjectType: 'party', subjectId: partyId, kind: REUSE_WITHDRAWN_EVENT })
    const withdrawnAt = withdrawals.map((event) => event.at).sort()[0] ?? null
    const own = {
      screenedAt: latestAt(screenings)?.createdAt ?? null,
      openMatches: (await waitingMatches(ctx, matches)).length,
      rating: latestAt(assessments)?.rating ?? null,
      decision: decided?.decision ?? null,
    }
    items.push({
      partyId,
      name: party.displayName,
      status: party.status,
      deal: deal === null ? null : { dealId: deal.id, community: deal.community, unit: deal.unit },
      sourceVerifiedAt: receipt.sourceVerifiedAt,
      receivedAt: row.createdAt,
      shareReference: receipt.shareReference,
      simulated: receipt.simulated,
      consentVersion: receipt.consent.textVersion,
      documents: receipt.documents.length,
      withdrawnAt,
      own,
      outstanding: reusedIdentityOutstanding({
        screened: own.screenedAt !== null,
        openMatches: own.openMatches,
        riskAssessed: own.rating !== null,
        decided: own.decision !== null,
      }),
    })
  }
  items.sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1))
  return { flagOn: reuseFlagOn(ctx), mayPrepare: mayPrepare(ctx), items }
}
