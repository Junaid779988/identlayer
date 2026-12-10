/**
 * No email gives a report away (CLAUDE.md rule 3). This sweeps every word in
 * src/messages/en/email.json, the party link and invitation emails, and
 * every template rendered with every stage and status, for tipping-off
 * material. It also checks the HTML and plain text parts and the Resend call
 * at the HTTP boundary.
 */
import { tippingOffWords, TippingOffEmailError } from '@identlayer/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import words from '../../messages/en/email.json'
import system from '../../messages/en/system.json'
import workspace from '../../messages/en/workspace.json'
import { createOutboxEmailGateway, createResendEmailGateway } from '../gateways/email'
import { NO_BRANDING, type EmailBranding } from './branding'
import { agentUpdateEmail, dealLabel, developerFileSharedEmail, memberInviteEmail, officerReminderEmail, partyLinkHtml, sendTemplated, walkthroughRequestHtml, type TemplatedEmail } from './templates'

function leaves(value: unknown, prefix = ''): [string, string][] {
  if (typeof value === 'string') return [[prefix, value]]
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix === '' ? key : `${prefix}.${key}`))
}

const BASE = 'https://demo.identlayer.test'
const TEAL: EmailBranding = { accent: '#0a6b5e', logo: null }

function everyTemplate(): TemplatedEmail[] {
  const out: TemplatedEmail[] = []
  for (const status of ['with_compliance', 'cleared', 'declined'] as const) {
    for (const linkExpired of [true, false]) {
      out.push(agentUpdateEmail({ organisation: 'Demo Realty', branding: TEAL, baseUrl: BASE, lines: [{ deal: 'Demo Marina, unit 4', status, linkExpired }] }))
    }
  }
  for (const stage of ['due_soon', 'due_today', 'overdue'] as const) {
    out.push(officerReminderEmail({ organisation: 'Demo Realty', branding: NO_BRANDING, baseUrl: BASE, stage, dueOn: '2026-12-12' }))
  }
  out.push(developerFileSharedEmail({ brokerage: 'Demo Realty', developer: 'Demo Developments', baseUrl: BASE, branding: NO_BRANDING }))
  return out
}

describe('tipping-off sweep', () => {
  it('no string in email.json carries a tipping-off word', () => {
    const problems = leaves(words).filter(([, text]) => tippingOffWords(text).length > 0)
    expect(problems).toEqual([])
  })

  it('nor do the party link and team invitation emails', () => {
    const problems = [...leaves(system.email, 'system.email'), ...leaves(workspace.email, 'workspace.email')].filter(([, text]) => tippingOffWords(text).length > 0)
    expect(problems).toEqual([])
  })

  it('every template, with every stage and status, renders clean in subject, text and HTML', () => {
    const all = everyTemplate()
    expect(all.length).toBe(10)
    for (const email of all) {
      const visible = `${email.subject}\n${email.text}\n${email.html.replace(/<[^>]*>/g, ' ')}`
      expect(tippingOffWords(visible), email.tag).toEqual([])
    }
  })

  it('an officer reminder names a date and never the item, its type or a deal', () => {
    for (const stage of ['due_soon', 'due_today', 'overdue'] as const) {
      const email = officerReminderEmail({ organisation: 'Demo Realty', branding: NO_BRANDING, baseUrl: BASE, stage, dueOn: '2026-12-12' })
      expect(email.text).toContain('12 December 2026')
      expect(Object.keys(email)).toEqual(['tag', 'subject', 'text', 'html', 'names', 'links'])
      expect(email.links).toEqual([`${BASE}/console/queue`])
      expect(email.names).toEqual(['Demo Realty'])
    }
  })

  it('a template refuses a value that would tip someone off, before anything is sent', async () => {
    expect(() => agentUpdateEmail({ organisation: 'Demo Realty', branding: NO_BRANDING, baseUrl: BASE, lines: [{ deal: 'Demo STR deal', status: 'cleared', linkExpired: false }] })).toThrow(TippingOffEmailError)
    /* A deal label passed without its names is checked word for word. */
    expect(() => agentUpdateEmail({ organisation: 'Demo Realty', branding: NO_BRANDING, baseUrl: BASE, lines: [{ deal: 'Demo Holding Tower', names: ['Demo Tower'], status: 'cleared', linkExpired: false }] })).toThrow(TippingOffEmailError)
    /* The brokerage's own name is one the developer already knows (review of the jobs pass): it is not read as words. */
    expect(() => developerFileSharedEmail({ brokerage: 'Demo Holding Realty', developer: 'Demo Developments', baseUrl: BASE, branding: NO_BRANDING })).not.toThrow()
    const outbox = createOutboxEmailGateway()
    const bad: TemplatedEmail = { tag: 'x', subject: 'Hello', text: 'A report is due', html: '<p>Hello</p>', names: [], links: [] }
    await expect(sendTemplated(outbox, { to: 'demo@identlayer.invalid', email: bad, sentAt: '2026-12-10T00:00:00.000Z' })).rejects.toBeInstanceOf(TippingOffEmailError)
    expect(await outbox.list()).toEqual([])
  })
})

describe('layout', () => {
  it('every template has an HTML part on the brand tokens and a plain text part', () => {
    for (const email of everyTemplate()) {
      expect(email.html).toMatch(/^<!DOCTYPE html>/)
      expect(email.html).toContain('#15203a')
      expect(email.text).not.toMatch(/<\w+[\s>]/)
      expect(email.text.length).toBeGreaterThan(40)
    }
  })

  it('the agent update, party link and developer notice carry the brokerage accent; with no branding the platform colour', () => {
    expect(agentUpdateEmail({ organisation: 'Demo Realty', branding: TEAL, baseUrl: BASE, lines: [{ deal: 'D', status: 'cleared', linkExpired: false }] }).html).toContain('#0a6b5e')
    expect(partyLinkHtml({ organisation: 'Demo Realty', branding: TEAL, text: 'Demo text.\n\nhttps://demo.identlayer.test/l/x', url: 'https://demo.identlayer.test/l/x' })).toContain('background:#0a6b5e')
    expect(developerFileSharedEmail({ brokerage: 'Demo Realty', developer: 'Demo Developments', baseUrl: BASE, branding: TEAL }).html).toContain('background:#0a6b5e')
    expect(developerFileSharedEmail({ brokerage: 'Demo Realty', developer: 'Demo Developments', baseUrl: BASE, branding: NO_BRANDING }).html).toContain('#2e48d6')
  })

  it('the team invitation keeps its plain text and gains the brand HTML with the brokerage accent; a walkthrough request too', () => {
    const text = workspace.email.invite.text.replace(/\{organisation\}/g, 'Demo Holding Realty').replace('{role}', 'Agent').replace('{url}', `${BASE}/invite/demo-token`)
    const email = memberInviteEmail({ organisation: 'Demo Holding Realty', branding: TEAL, subject: 'Join Demo Holding Realty on identlayer', text, url: `${BASE}/invite/demo-token` })
    expect(email.text).toBe(text)
    expect(email.tag).toBe('member_invite')
    expect(email.html).toMatch(/^<!DOCTYPE html>/)
    expect(email.html).toContain('background:#0a6b5e')
    expect(email.html).toContain(`href="${BASE}/invite/demo-token"`)
    expect(tippingOffWords(email.html.replace(/<[^>]*>/g, ' ').replace(/Demo Holding Realty/g, ''))).toEqual([])
    expect(() => memberInviteEmail({ organisation: 'Demo Realty', branding: NO_BRANDING, subject: 'Join', text: 'A report is waiting', url: `${BASE}/invite/demo-token` })).toThrow(TippingOffEmailError)
    const walkthrough = walkthroughRequestHtml({ subject: 'Walkthrough for Demo Estates', text: 'Intro\nName: Demo Person' })
    expect(walkthrough).toContain('#15203a')
    expect(walkthrough).toContain('<li style="margin:0 0 8px 0;">Name: Demo Person</li>')
  })

  it('a deal is named by community and unit, or by the day it was added, never by a person', () => {
    expect(dealLabel({ community: 'Demo Marina', unit: '4', createdAt: '2026-12-01T00:00:00Z' })).toBe('Demo Marina, unit 4')
    expect(dealLabel({ community: null, unit: null, createdAt: '2026-12-01T00:00:00Z' })).toBe('Deal added 1 December 2026')
  })
})

describe('the outbox and Resend', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('the outbox keeps one email per idempotency key', async () => {
    const outbox = createOutboxEmailGateway()
    const [email] = everyTemplate()
    const first = await sendTemplated(outbox, { to: 'demo@identlayer.invalid', email: email!, sentAt: '2026-12-10T00:00:00.000Z', idempotencyKey: 'k1' })
    const second = await sendTemplated(outbox, { to: 'demo@identlayer.invalid', email: email!, sentAt: '2026-12-10T00:00:00.000Z', idempotencyKey: 'k1' })
    expect(second.id).toBe(first.id)
    expect(await outbox.list()).toHaveLength(1)
  })

  it('Resend gets the HTML, the text, the tag and the Idempotency-Key, at its emails endpoint', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init })
      return new Response(JSON.stringify({ id: 'demo-email-id' }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    const gateway = createResendEmailGateway({ RESEND_API_KEY: 're_demo_key', EMAIL_FROM: 'Demo <demo@identlayer.invalid>' } as unknown as NodeJS.ProcessEnv)
    const email = officerReminderEmail({ organisation: 'Demo Realty', branding: NO_BRANDING, baseUrl: BASE, stage: 'due_today', dueOn: '2026-12-12' })
    const sent = await sendTemplated(gateway, { to: 'officer@demo.identlayer.invalid', email, sentAt: '2026-12-10T00:00:00.000Z', idempotencyKey: 'reminder:demo:due_today:0' })
    expect(sent.id).toBe('demo-email-id')
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://api.resend.com/emails')
    const headers = new Headers(calls[0]!.init.headers)
    expect(headers.get('idempotency-key')).toBe('reminder:demo:due_today:0')
    const body = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>
    expect(body).toMatchObject({ to: 'officer@demo.identlayer.invalid', subject: email.subject, text: email.text, html: email.html, tags: [{ name: 'kind', value: 'officer_deadline_reminder' }] })
  })
})

describe('the branding settings copy says the sizes the logo is drawn at (review of the email pass)', () => {
  it('names the link page size from the page itself, the email size from core, and the buyer file size', async () => {
    const { EMAIL_LOGO_MAX_HEIGHT, EMAIL_LOGO_MAX_WIDTH } = await import('@identlayer/core')
    const fs = await import('node:fs')
    const path = await import('node:path')
    const page = fs.readFileSync(path.resolve(__dirname, '../../app/l/[token]/page.tsx'), 'utf8')
    /* The link page draws the logo 40 tall (h-10) and at most 200 wide, the same box as the email. */
    expect(page).toMatch(/data-testid="link-logo"/)
    expect(page).toContain('h-10 w-auto max-w-[200px]')
    const line = workspace.settings.logoWhere
    expect(line).toContain(`${EMAIL_LOGO_MAX_HEIGHT} pixels tall and ${EMAIL_LOGO_MAX_WIDTH} wide`)
    expect(line).toContain('44 points tall on the buyer file')
    expect(line).not.toMatch(/64 pixels/)
    expect(EMAIL_LOGO_MAX_HEIGHT).toBe(40)
    expect(EMAIL_LOGO_MAX_WIDTH).toBe(200)
    /* With no logo, emails show the name in text (core renderEmail) and the colour, as links do. */
    expect(workspace.settings.logoNone).toMatch(/links and emails show your name and colour/i)
  })
})
