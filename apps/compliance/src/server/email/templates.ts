/**
 * Every email the platform writes from a template: the words come from
 * src/messages/en/email.json (the party link email's subject and text from
 * system.json, the team invitation's from workspace.json), the layout from
 * renderEmail in packages/core (design tokens, the brokerage's accent and
 * logo, an HTML and a plain text part; the branding is read by ./branding.ts).
 *
 * No tipping off (CLAUDE.md rule 3): each template takes only values that are
 * safe for its reader, and every email to a reader (party link, team
 * invitation, agent update, officer reminder, developer notice) passes
 * assertNoTippingOff when it is built and again in sendTemplated, the only
 * way they are handed to the provider. The check reads the subject, the
 * plain text, the HTML's words and its shown attributes (alt, title) with
 * the names the reader knows and the
 * template's own links taken out (`links`); each link must be one of our own
 * paths (core EMAIL_LINK_PATHS), so the random token in a party link or an
 * invitation never stops an email and no address carries a word. The one
 * email not checked is a walkthrough request, which goes to our own inbox
 * with the requester's own words (walkthroughRequestHtml). templates.test.ts
 * sweeps every template and every message string in email.json, system.json
 * and workspace.json.
 *
 * Resend: `html`, `text`, `tags` and the `Idempotency-Key` request option are
 * taken from the installed SDK's types (resend 6.43.0,
 * node_modules/resend/dist/index.d.mts: CreateEmailBaseOptions,
 * IdempotentRequest), used by ../gateways/email.ts.
 */
import { assertNoTippingOff, renderEmail, type EmailContent, type EmailLogoRef } from '@identlayer/core'
import { fill } from '../../components/link/copy'
import { formatDate } from '../../i18n/format'
import words from '../../messages/en/email.json'
import type { EmailGateway, EmailInlineImage, EmailMessage } from '../gateways/types'
import { brandingInline, NO_BRANDING, type EmailBranding } from './branding'

export interface TemplatedEmail {
  tag: string
  subject: string
  text: string
  html: string
  /** Names the reader already knows that the email repeats (brokerage, developer, a deal's community and unit). Not read as tipping-off words. */
  names: readonly string[]
  /** The addresses the email links to, each one of our own paths (core EMAIL_LINK_PATHS). Taken out before the words are read, so a link's random token is never read as words. */
  links: readonly string[]
  /** The brokerage's logo, carried inside the message and shown by `cid:` (./branding.ts). Present only when there is one. */
  inline?: EmailInlineImage[]
}

/** The logo reference renderEmail draws, or none. */
function logoRef(branding: EmailBranding): EmailLogoRef | null {
  return branding.logo === null ? null : branding.logo.ref
}

/** The inline images to send, only when the HTML refers to them. */
function withInline<T extends object>(email: T, branding: EmailBranding): T & { inline?: EmailInlineImage[] } {
  const inline = brandingInline(branding)
  return inline.length > 0 ? { ...email, inline } : email
}

function build(tag: string, subject: string, content: EmailContent, names: readonly string[], branding: EmailBranding = NO_BRANDING): TemplatedEmail {
  const { html, text } = renderEmail({ ...content, accent: branding.accent, logo: logoRef(branding) })
  const email = withInline({ tag, subject, text, html, names: [...names], links: content.action ? [content.action.url] : [] }, branding)
  assertNoTippingOff(email, email.names)
  return email
}

/** Send a templated email. Refuses (TippingOffEmailError) before the provider sees anything a reader must not learn. */
export async function sendTemplated(gateway: EmailGateway, input: { to: string; email: TemplatedEmail; sentAt: string; idempotencyKey?: string }): Promise<{ id: string }> {
  assertNoTippingOff(input.email, input.email.names)
  const message: EmailMessage = {
    to: input.to,
    subject: input.email.subject,
    text: input.email.text,
    html: input.email.html,
    tag: input.email.tag,
    sentAt: input.sentAt,
    ...(input.idempotencyKey !== undefined ? { idempotencyKey: input.idempotencyKey } : {}),
    ...(input.email.inline !== undefined && input.email.inline.length > 0 ? { inline: input.email.inline } : {}),
  }
  return gateway.send(message)
}

/** How a deal is named in an email: its community and unit, or the day it was added. Never a party's name. */
export function dealLabel(deal: { community: string | null; unit: string | null; createdAt: string }): string {
  if (deal.community && deal.unit) return fill(words.common.dealLabel, { community: deal.community, unit: deal.unit })
  if (deal.community) return fill(words.common.dealLabelCommunity, { community: deal.community })
  return fill(words.common.dealLabelAdded, { date: formatDate(deal.createdAt) })
}

/** The parts of a deal's name that come from the brokerage's own record, for TemplatedEmail.names. */
export function dealNames(deal: { community: string | null; unit: string | null }): string[] {
  return [deal.community, deal.unit].filter((value): value is string => value !== null && value.trim() !== '')
}

/* Buyer and seller -------------------------------------------------------- */

/** The party link email's HTML part, with the brokerage's accent and logo (send `brandingInline(branding)` with it). The plain text part is system.email.partyLink.text, unchanged. */
export function partyLinkHtml(input: { organisation: string; branding: EmailBranding; text: string; url: string }): string {
  const paragraphs = input.text.split('\n\n').filter((line) => line.trim() !== '' && line.trim() !== input.url)
  const { html } = renderEmail({
    from: input.organisation,
    heading: words.partyLink.heading,
    paragraphs,
    action: { label: words.partyLink.action, url: input.url },
    footer: fill(words.common.footer, { organisation: input.organisation }),
    accent: input.branding.accent,
    logo: logoRef(input.branding),
  })
  return html
}

/**
 * The party link email: subject and plain text from system.email.partyLink
 * (filled by the caller), the HTML from partyLinkHtml. The reader is told the
 * brokerage's name, the link and when it stops working. Checked like every
 * other template: the address is listed in `links`, so its random token is
 * never read as words, and every other word is.
 */
export function partyLinkEmail(input: { organisation: string; branding: EmailBranding; subject: string; text: string; url: string }): TemplatedEmail {
  const html = partyLinkHtml({ organisation: input.organisation, branding: input.branding, text: input.text, url: input.url })
  const email: TemplatedEmail = withInline({ tag: 'party_link', subject: input.subject, text: input.text, html, names: [input.organisation], links: [input.url] }, input.branding)
  assertNoTippingOff(email, email.names)
  return email
}

/* Team invitations ------------------------------------------------------- */

/**
 * The team invitation: the plain text part is workspace.email.invite.text,
 * unchanged; the HTML part is the same words on the brand template with the
 * brokerage's accent. The reader is told the organisation and the role only.
 */
export function memberInviteEmail(input: { organisation: string; branding: EmailBranding; subject: string; text: string; url: string }): TemplatedEmail {
  const paragraphs = input.text.split('\n\n').filter((line) => line.trim() !== '' && !line.includes(input.url))
  const { html } = renderEmail({
    from: input.organisation,
    heading: fill(words.memberInvite.heading, { organisation: input.organisation }),
    paragraphs,
    action: { label: words.memberInvite.action, url: input.url },
    footer: fill(words.common.footer, { organisation: input.organisation }),
    accent: input.branding.accent,
    logo: logoRef(input.branding),
  })
  const email: TemplatedEmail = withInline({ tag: 'member_invite', subject: input.subject, text: input.text, html, names: [input.organisation], links: [input.url] }, input.branding)
  assertNoTippingOff(email, email.names)
  return email
}

/* Walkthrough requests ---------------------------------------------------- */

/**
 * The HTML part of a walkthrough request, to our own inbox: the lines the
 * person typed, escaped, on the brand template. Not swept for tipping-off
 * words: it goes to the platform team, never to a party, and the words are
 * the requester's own (a topic such as "reporting" must still arrive).
 */
export function walkthroughRequestHtml(input: { subject: string; text: string }): string {
  const lines = input.text.split('\n')
  const [first = '', ...rest] = lines
  const { html } = renderEmail({
    from: words.walkthrough.from,
    heading: input.subject,
    paragraphs: first.trim() === '' ? [] : [first],
    items: rest.filter((line) => line.trim() !== ''),
    footer: words.walkthrough.footer,
    accent: null,
  })
  return html
}

/* Agents ------------------------------------------------------------------ */

/** The only three things an agent is told about a deal (AgentDealStatus in ../usecases/dealStatusForAgent.ts). */
export type AgentUpdateStatus = 'with_compliance' | 'cleared' | 'declined'

export interface AgentUpdateLine {
  deal: string
  status: AgentUpdateStatus
  /** A party link on the deal ran out unused. */
  linkExpired: boolean
  /** The community and unit in `deal` (dealNames). */
  names?: readonly string[]
}

export function agentUpdateEmail(input: { organisation: string; branding: EmailBranding; baseUrl: string; lines: readonly AgentUpdateLine[] }): TemplatedEmail {
  const items: string[] = []
  for (const line of input.lines) {
    items.push(fill(words.agentUpdate.status[line.status], { deal: line.deal }))
    if (line.linkExpired) items.push(fill(words.agentUpdate.linkExpired, { deal: line.deal }))
  }
  return build('agent_update', fill(words.agentUpdate.subject, { organisation: input.organisation }), {
    from: input.organisation,
    heading: words.agentUpdate.heading,
    paragraphs: [words.agentUpdate.intro],
    items,
    action: { label: words.agentUpdate.action, url: `${input.baseUrl}/app` },
    footer: fill(words.agentUpdate.footer, { organisation: input.organisation }),
  }, [input.organisation, ...input.lines.flatMap((line) => line.names ?? [])], input.branding)
}

/* Officers ---------------------------------------------------------------- */

export type ReminderStageName = 'due_soon' | 'due_today' | 'overdue'

/** Says when, never what: the reader signs in to see the item (an email can be forwarded). */
/** `queuePath`: where the officer works the queue: the console for the brokerage's own officers, the desk for its named desk officer. */
export function officerReminderEmail(input: { organisation: string; branding: EmailBranding; baseUrl: string; stage: ReminderStageName; dueOn: string; queuePath?: '/console/queue' | '/desk/queue' }): TemplatedEmail {
  return build('officer_deadline_reminder', fill(words.officerReminder.subject[input.stage], { organisation: input.organisation }), {
    from: input.organisation,
    heading: words.officerReminder.heading[input.stage],
    paragraphs: [fill(words.officerReminder.body, { date: formatDate(input.dueOn) }), words.officerReminder.privacy],
    action: { label: words.officerReminder.action, url: `${input.baseUrl}${input.queuePath ?? '/console/queue'}` },
    footer: fill(words.officerReminder.footer, { organisation: input.organisation }),
  }, [input.organisation], input.branding)
}

/* Developers -------------------------------------------------------------- */

/**
 * To a developer's people when a brokerage shares a buyer file. Sent in the
 * brokerage's name (it comes "from" the brokerage), so it carries the
 * brokerage's branding (brief 12), as the shared file itself already shows
 * the brokerage's logo to the developer (brandingLogoOf). It names the
 * brokerage and the developer only.
 */
export function developerFileSharedEmail(input: { brokerage: string; developer: string; baseUrl: string; branding: EmailBranding }): TemplatedEmail {
  const values = { brokerage: input.brokerage, developer: input.developer }
  return build('developer_file_shared', fill(words.developerFileShared.subject, values), {
    from: input.brokerage,
    heading: words.developerFileShared.heading,
    paragraphs: [fill(words.developerFileShared.body, values)],
    action: { label: words.developerFileShared.action, url: `${input.baseUrl}/developer` },
    footer: fill(words.developerFileShared.footer, values),
  }, [input.brokerage, input.developer], input.branding)
}
