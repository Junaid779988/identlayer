/**
 * Every email the platform writes from a template: the words come from
 * src/messages/en/email.json, the layout from renderEmail in packages/core
 * (design tokens, the brokerage's accent, an HTML and a plain text part).
 *
 * No tipping off (CLAUDE.md rule 3): each template takes only values that are
 * safe for its reader, and every message passes assertNoTippingOff before it
 * is handed to the provider (sendTemplated). templates.test.ts sweeps every
 * template and every message string in email.json.
 *
 * Resend: `html`, `text`, `tags` and the `Idempotency-Key` request option are
 * taken from the installed SDK's types (resend 6.43.0,
 * node_modules/resend/dist/index.d.mts: CreateEmailBaseOptions,
 * IdempotentRequest), used by ../gateways/email.ts.
 */
import { assertNoTippingOff, renderEmail, type EmailContent } from '@identlayer/core'
import { fill } from '../../components/link/copy'
import { formatDate } from '../../i18n/format'
import words from '../../messages/en/email.json'
import type { EmailGateway, EmailMessage } from '../gateways/types'

export interface TemplatedEmail {
  tag: string
  subject: string
  text: string
  html: string
  /** Names the reader already knows that the email repeats (brokerage, developer, a deal's community and unit). Not read as tipping-off words. */
  names: readonly string[]
}

function build(tag: string, subject: string, content: EmailContent, names: readonly string[]): TemplatedEmail {
  const { html, text } = renderEmail(content)
  const email = { tag, subject, text, html, names: [...names] }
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

/** The party link email's HTML part. The plain text part is system.email.partyLink.text, unchanged. */
export function partyLinkHtml(input: { organisation: string; accent: string | null; text: string; url: string }): string {
  const paragraphs = input.text.split('\n\n').filter((line) => line.trim() !== '' && line.trim() !== input.url)
  const { html } = renderEmail({
    from: input.organisation,
    heading: words.partyLink.heading,
    paragraphs,
    action: { label: words.partyLink.action, url: input.url },
    footer: fill(words.common.footer, { organisation: input.organisation }),
    accent: input.accent,
  })
  return html
}

/* Team invitations ------------------------------------------------------- */

/**
 * The team invitation: the plain text part is workspace.email.invite.text,
 * unchanged; the HTML part is the same words on the brand template with the
 * brokerage's accent. The reader is told the organisation and the role only.
 */
export function memberInviteEmail(input: { organisation: string; accent: string | null; subject: string; text: string; url: string }): TemplatedEmail {
  const paragraphs = input.text.split('\n\n').filter((line) => line.trim() !== '' && !line.includes(input.url))
  const { html } = renderEmail({
    from: input.organisation,
    heading: fill(words.memberInvite.heading, { organisation: input.organisation }),
    paragraphs,
    action: { label: words.memberInvite.action, url: input.url },
    footer: fill(words.common.footer, { organisation: input.organisation }),
    accent: input.accent,
  })
  const email: TemplatedEmail = { tag: 'member_invite', subject: input.subject, text: input.text, html, names: [input.organisation] }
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

export function agentUpdateEmail(input: { organisation: string; accent: string | null; baseUrl: string; lines: readonly AgentUpdateLine[] }): TemplatedEmail {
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
    accent: input.accent,
  }, [input.organisation, ...input.lines.flatMap((line) => line.names ?? [])])
}

/* Officers ---------------------------------------------------------------- */

export type ReminderStageName = 'due_soon' | 'due_today' | 'overdue'

/** Says when, never what: the reader signs in to see the item (an email can be forwarded). */
/** `queuePath`: where the officer works the queue: the console for the brokerage's own officers, the desk for its named desk officer. */
export function officerReminderEmail(input: { organisation: string; accent: string | null; baseUrl: string; stage: ReminderStageName; dueOn: string; queuePath?: '/console/queue' | '/desk/queue' }): TemplatedEmail {
  return build('officer_deadline_reminder', fill(words.officerReminder.subject[input.stage], { organisation: input.organisation }), {
    from: input.organisation,
    heading: words.officerReminder.heading[input.stage],
    paragraphs: [fill(words.officerReminder.body, { date: formatDate(input.dueOn) }), words.officerReminder.privacy],
    action: { label: words.officerReminder.action, url: `${input.baseUrl}${input.queuePath ?? '/console/queue'}` },
    footer: fill(words.officerReminder.footer, { organisation: input.organisation }),
    accent: input.accent,
  }, [input.organisation])
}

/* Developers -------------------------------------------------------------- */

export function developerFileSharedEmail(input: { brokerage: string; developer: string; baseUrl: string }): TemplatedEmail {
  const values = { brokerage: input.brokerage, developer: input.developer }
  return build('developer_file_shared', fill(words.developerFileShared.subject, values), {
    from: input.brokerage,
    heading: words.developerFileShared.heading,
    paragraphs: [fill(words.developerFileShared.body, values)],
    action: { label: words.developerFileShared.action, url: `${input.baseUrl}/developer` },
    footer: fill(words.developerFileShared.footer, values),
    /* The developer reads the platform's colours, not the brokerage's. */
    accent: null,
  }, [input.brokerage, input.developer])
}
