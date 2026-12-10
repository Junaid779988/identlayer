import { z } from 'zod'
import { dealFor, parse, partyFor, requireWriter, type Ctx } from './_ctx'
import { createPartyLink, PARTY_LINK_MAX_TTL_HOURS } from './_links'
import { defaultLinkLifetimeHours } from './workspaceSettings'

export { PARTY_LINK_DEFAULT_TTL_HOURS, PARTY_LINK_MAX_TTL_HOURS, PARTY_LINK_PURPOSE, partyLinkUrl } from './_links'

export const issuePartyLinkInput = z.object({
  partyId: z.string().min(1),
  dealId: z.string().min(1).nullable().default(null),
  /** When not given, the brokerage's link default (Settings, link defaults; workspaceSettings.ts). */
  ttlHours: z.number().int().positive().max(PARTY_LINK_MAX_TTL_HOURS).optional(),
  /** When given, the link is also sent by email. */
  email: z.email().optional(),
})
export type IssuePartyLinkInput = z.input<typeof issuePartyLinkInput>

/**
 * Issue a link for one party. Only the hash of the token is stored. The token
 * itself is returned once, here, to be sent or copied, and cannot be read back.
 *
 * Only a signed-in member who may write can do this. The holder of a link
 * cannot: they could otherwise give themselves a fresh link whenever theirs
 * was about to expire, or have the brokerage email an address of their choice.
 * (An owner added through a company's link gets a link from addOwner.)
 */
export async function issuePartyLink(ctx: Ctx, input: IssuePartyLinkInput) {
  return issuePartyLinkWithin(ctx, input, undefined)
}

/**
 * issuePartyLink with more writes in the link's own transaction (createPartyLink's
 * `within`): the desk's line when a managed officer issues the link
 * (deskIssuePartyLink). The same checks, the same link, event and email.
 */
export async function issuePartyLinkWithin(ctx: Ctx, input: IssuePartyLinkInput, within: ((linkId: string) => Promise<void>) | undefined) {
  requireWriter(ctx)
  const data = parse(issuePartyLinkInput, input)
  const party = await partyFor(ctx, data.partyId)
  if (data.dealId !== null) await dealFor(ctx, data.dealId)
  const ttlHours = data.ttlHours ?? (await defaultLinkLifetimeHours(ctx))
  return createPartyLink(ctx, { partyId: party.id, dealId: data.dealId, ttlHours, email: data.email, within })
}
