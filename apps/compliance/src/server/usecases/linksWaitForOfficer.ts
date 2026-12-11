/**
 * Question 265 (doors pass, 11 December 2026): while an organisation has no
 * one the system reads as its officer (someone who may decide now, core
 * decidersOf: the officer the accepted approval names, at the brokerage or
 * the desk, or a deputy; officers pass), a buyer or seller who agrees to the checks through a
 * link reads as not having agreed, and cannot start the identity check
 * (consentRecorded in system.ts, linkFlowView.ts). The owner has not decided
 * whether links should wait for a named officer, so sending one is not
 * refused here; the screens that send links say why first.
 *
 * Brief 5 ("Create deals, send links": agent, officer, owner) and brief 8
 * ("Agent: creates a deal ... Sends each party a link") say who sends links
 * and do not make them wait for an officer, so this only warns.
 */
import { requireWriter, type Ctx } from './_ctx'

/**
 * `awaitingCheck`: an officer is named and the latest approval upload waits
 * for the platform's check, so nobody counts as the officer yet (officers
 * pass, 11 December 2026: core decidersOf counts nobody until an approval is
 * accepted; questions 283 and 293). Then there is nobody to name, only a
 * check to wait for. Yes or no only, as the onboarding status shows the owner.
 */
export type LinksWaitForOfficer = { waiting: false } | { waiting: true; youName: boolean; awaitingCheck: boolean }

/**
 * For whoever may send links: whether links wait for an officer to be
 * named, and whether the person asking is the one who names one (a brokerage's owner,
 * at /onboarding/officer). Yes or no only, no name and no officer-only fact.
 */
export async function linksWaitForOfficer(ctx: Ctx): Promise<LinksWaitForOfficer> {
  const user = requireWriter(ctx)
  if (await ctx.system.officerNamed(ctx.orgId)) return { waiting: false }
  const approval = await ctx.system.officerApproval(ctx.orgId)
  return { waiting: true, youName: user.role === 'owner' && user.orgType === 'brokerage', awaitingCheck: approval?.status === 'submitted' }
}
