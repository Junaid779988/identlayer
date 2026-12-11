/** Shared by the two use-cases that create a party link: issuePartyLink and addOwner. */
import { issueLink, LINK_LIFETIME_DEFAULT_HOURS, LINK_LIFETIME_MAX_HOURS } from '@identlayer/core'
import { formatDateTime } from '../../i18n/format'
import system from '../../messages/en/system.json'
import { emailBranding } from '../email/branding'
import { partyLinkEmail, sendTemplated, type TemplatedEmail } from '../email/templates'
import { dealerScopeAmount, LINK_SECTOR_KEY } from '../../components/link/sector-copy'
import { emit, packFor, rootsOf, UseCaseError, type Ctx } from './_ctx'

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
/**
 * The party link email's words in the organisation's sector (sector pass):
 * real estate's for a brokerage, the sector's own for a dealer, a corporate
 * service provider or an accountant, each resting on what its pack cites (as
 * the link flow's words do, components/link/sector-copy.ts).
 */
async function partyLinkText(ctx: Ctx): Promise<string> {
  const key = LINK_SECTOR_KEY[(await packFor(ctx)).id]
  if (key === null) return system.email.partyLink.text
  return system.email.partyLinkSectors[key].text.split('{scopeAmount}').join(dealerScopeAmount())
}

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
  const url = partyLinkUrl(ctx.baseUrl, issued.token)
  /*
   * The email is written and checked for tipping-off words before anything
   * is stored (partyLinkEmail refuses with TippingOffEmailError), so a
   * refusal leaves no link behind. It is sent after the write.
   */
  let email: TemplatedEmail | null = null
  if (data.email !== undefined) {
    const org = await ctx.system.publicOrganisation(ctx.orgId)
    const branding = await emailBranding({ system: ctx.system, storage: ctx.gateways.storage }, ctx.orgId)
    const values = { organisation: org?.name ?? 'identlayer', url, date: formatDateTime(issued.record.expiresAt) }
    /* The same words with the brokerage's accent and logo (../email/templates.ts, ../email/branding.ts). */
    email = partyLinkEmail({ organisation: values.organisation, branding, subject: fill(system.email.partyLink.subject, values), text: fill(await partyLinkText(ctx), values), url })
  }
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
  if (email !== null && data.email !== undefined) {
    /* One email per link, however often the send is retried (Resend's Idempotency-Key, ../gateways/email.ts). The link id only, no personal data. */
    await sendTemplated(ctx.gateways.email, { to: data.email, email, sentAt: ctx.now.toISOString(), idempotencyKey: `party-link:${link.id}` })
  }
  return { linkId: link.id, token: issued.token, url, expiresAt: link.expiresAt }
}
