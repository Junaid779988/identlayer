import { issueLink } from '@identlayer/core'
import { z } from 'zod'
import { dealFor, emit, parse, partyFor, requireWriter, type Ctx } from './_ctx'

/** The one purpose a party link has today: completing that party's own checks. */
export const PARTY_LINK_PURPOSE = 'party_checks'
/** How long a link lives unless the brokerage chooses otherwise. Our default, not a rule. */
export const PARTY_LINK_DEFAULT_TTL_HOURS = 72
export const PARTY_LINK_MAX_TTL_HOURS = 24 * 14

export const issuePartyLinkInput = z.object({
  partyId: z.string().min(1),
  dealId: z.string().min(1).nullable().default(null),
  ttlHours: z.number().int().positive().max(PARTY_LINK_MAX_TTL_HOURS).default(PARTY_LINK_DEFAULT_TTL_HOURS),
  /** When given, the link is also sent by email. */
  email: z.email().optional(),
  locale: z.enum(['en', 'ar']).default('en'),
})
export type IssuePartyLinkInput = z.input<typeof issuePartyLinkInput>

export function partyLinkUrl(baseUrl: string, token: string, locale: 'en' | 'ar'): string {
  return `${baseUrl}${locale === 'ar' ? '/ar' : ''}/l/${token}`
}

/**
 * Issue a link for one party. Only the hash of the token is stored. The token
 * itself is returned once, here, to be sent or copied, and cannot be read back.
 */
export async function issuePartyLink(ctx: Ctx, input: IssuePartyLinkInput) {
  if (ctx.caller.kind === 'user') requireWriter(ctx)
  const data = parse(issuePartyLinkInput, input)
  const party = await partyFor(ctx, data.partyId)
  if (data.dealId !== null) await dealFor(ctx, data.dealId)
  const issued = issueLink({
    partyId: party.id,
    dealId: data.dealId,
    purpose: PARTY_LINK_PURPOSE,
    ttlMs: data.ttlHours * 3_600_000,
    now: ctx.now.getTime(),
    ...(ctx.random ? { random: ctx.random } : {}),
  })
  const link = await ctx.store.links.insert(ctx.orgId, issued.record)
  const url = partyLinkUrl(ctx.baseUrl, issued.token, data.locale)
  await emit(ctx, {
    subjectType: 'party',
    subjectId: party.id,
    kind: 'link.issued',
    summary: data.email !== undefined ? 'Link sent by email' : 'Link created',
    payload: { linkId: link.id, dealId: data.dealId, expiresAt: link.expiresAt },
  })
  if (data.email !== undefined) {
    const org = await ctx.system.publicOrganisation(ctx.orgId)
    const from = org?.name ?? 'identlayer'
    await ctx.gateways.email.send({
      to: data.email,
      tag: 'party_link',
      subject: data.locale === 'ar' ? `${from}: أكمل التحقق من هويتك` : `${from}: complete your checks`,
      text:
        data.locale === 'ar'
          ? `يطلب منك ${from} إكمال بعض الخطوات قبل إتمام الصفقة. يتطلب القانون في الإمارات من الوسيط التأكد من هويتك.\n\n${url}\n\nتنتهي صلاحية هذا الرابط في ${link.expiresAt}.`
          : `${from} asks you to complete a few steps before the sale. UAE law requires your broker to confirm who you are.\n\n${url}\n\nThis link stops working on ${link.expiresAt}.`,
    })
  }
  return { linkId: link.id, token: issued.token, url, expiresAt: link.expiresAt }
}
