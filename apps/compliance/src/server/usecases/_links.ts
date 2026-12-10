/** Shared by the two use-cases that create a party link: issuePartyLink and addOwner. */
import { issueLink, LINK_LIFETIME_DEFAULT_HOURS, LINK_LIFETIME_MAX_HOURS } from '@identlayer/core'
import { formatDateTime } from '../../i18n/format'
import system from '../../messages/en/system.json'
import { brandingInline, emailBranding } from '../email/branding'
import { partyLinkHtml } from '../email/templates'
import { emit, rootsOf, UseCaseError, type Ctx } from './_ctx'

/** The one purpose a party link has today: completing that party's own checks. */
export const PARTY_LINK_PURPOSE = 'party_checks'
/** How long a link lives unless the brokerage chooses otherwise (core workspace-settings.ts). Our default, not a rule (open question 142). */
export const PARTY_LINK_DEFAULT_TTL_HOURS = LINK_LIFETIME_DEFAULT_HOURS
export const PARTY_LINK_MAX_TTL_HOURS = LINK_LIFETIME_MAX_HOURS

export function partyLinkUrl(baseUrl: string, token: string): string {
  return `${baseUrl}/l/${token}`
}

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')

export interface NewPartyLink {
  partyId: string
  dealId: string | null
  ttlHours: number
  email?: string | undefined
  /**
   * More writes that stand or fall with the link and its event, run inside the
   * same ctx.system.atomically after them: the desk's own line when a managed
   * officer issues the link (deskIssuePartyLink). Never an outside call; the
   * email still goes after the write.
   */
  within?: ((linkId: string) => Promise<void>) | undefined
}

/**
 * Create the link, store the hash of its token, write the event and send the
 * email. The caller has already decided that the actor may do this for this
 * party: this function checks only that the party belongs on the deal named.
 */
export async function createPartyLink(ctx: Ctx, data: NewPartyLink) {
  if (data.dealId !== null) {
    const roots = await rootsOf(ctx, data.partyId)
    const onDeal = await ctx.store.dealParties.list(ctx.orgId, { dealId: data.dealId })
    if (!onDeal.some((row) => roots.has(row.partyId))) throw new UseCaseError('invalid_input', 'This party is not on that deal', ['dealId'])
  }
  const issued = issueLink({
    partyId: data.partyId,
    dealId: data.dealId,
    purpose: PARTY_LINK_PURPOSE,
    ttlMs: data.ttlHours * 3_600_000,
    now: ctx.now.getTime(),
    ...(ctx.random ? { random: ctx.random } : {}),
  })
  /* The link and its event are one write; the email goes after, outside it. */
  const link = await ctx.system.atomically(async () => {
    const row = await ctx.store.links.insert(ctx.orgId, issued.record)
    await emit(ctx, {
      subjectType: 'party',
      subjectId: data.partyId,
      kind: 'link.issued',
      summary: data.email !== undefined ? 'Link sent by email' : 'Link created',
      payload: { linkId: row.id, dealId: data.dealId, expiresAt: row.expiresAt },
    })
    if (data.within !== undefined) await data.within(row.id)
    return row
  })
  const url = partyLinkUrl(ctx.baseUrl, issued.token)
  if (data.email !== undefined) {
    const org = await ctx.system.publicOrganisation(ctx.orgId)
    const branding = await emailBranding({ system: ctx.system, storage: ctx.gateways.storage }, ctx.orgId)
    const inline = brandingInline(branding)
    const values = { organisation: org?.name ?? 'identlayer', url, date: formatDateTime(link.expiresAt) }
    const text = fill(system.email.partyLink.text, values)
    await ctx.gateways.email.send({
      to: data.email,
      tag: 'party_link',
      subject: fill(system.email.partyLink.subject, values),
      text,
      /* The same words with the brokerage's accent and logo (../email/templates.ts, ../email/branding.ts). */
      html: partyLinkHtml({ organisation: values.organisation, branding, text, url }),
      ...(inline.length > 0 ? { inline } : {}),
      sentAt: ctx.now.toISOString(),
      /* One email per link, however often the send is retried (Resend's Idempotency-Key, ../gateways/email.ts). The link id only, no personal data. */
      idempotencyKey: `party-link:${link.id}`,
    })
  }
  return { linkId: link.id, token: issued.token, url, expiresAt: link.expiresAt }
}
