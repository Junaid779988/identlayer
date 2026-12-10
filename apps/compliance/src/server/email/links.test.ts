/**
 * The links in an email never stop it, and never let a word through (email
 * pass). The party link and the team invitation carry a random token in
 * their address; before this pass the party link email skipped the
 * tipping-off check because a token such as "...-hold-..." would have
 * refused a real email. Now every listed link is one of our own paths (core
 * EMAIL_LINK_PATHS) and is taken out before the words are read.
 *
 * Property test: many seeded random tokens, a sixth of them plain and the
 * rest starting with, ending with, equal to or containing a refused word,
 * through the real templates and the real words (system.json,
 * workspace.json, email.json).
 */
import { tippingOffWords, TippingOffEmailError } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../../test/harness'
import system from '../../messages/en/system.json'
import workspace from '../../messages/en/workspace.json'
import { createOutboxEmailGateway } from '../gateways/email'
import { DEMO_ORGS } from '../personas'
import { issuePartyLink } from '../usecases'
import { NO_BRANDING, type EmailBranding } from './branding'
import { memberInviteEmail, partyLinkEmail, sendTemplated } from './templates'

const DEMO_REALTY = DEMO_ORGS.realty.id

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const BANNED = ['report', 'Reports', 'reporting', 'filed', 'suspicious', 'goaml', 'FIU', 'STR', 'SAR', 'REAR', 'hold', 'holds', 'investigation', 'freeze', 'frozen', 'sanctioned', 'match', 'flag', 'terrorist', 'police']
const TEAL: EmailBranding = { accent: '#0a6b5e', logo: null }

/** Seeded (mulberry32), so a failing token can be replayed. */
function prng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function tokens(count: number, seed: number): string[] {
  const next = prng(seed)
  const random = (length: number) => Array.from({ length }, () => ALPHABET[Math.floor(next() * ALPHABET.length)] ?? 'A').join('')
  return Array.from({ length: count }, (_, i) => {
    const word = BANNED[Math.floor(next() * BANNED.length)] ?? 'report'
    switch (i % 6) {
      case 0:
        return random(43)
      case 1:
        return `${word}${random(43 - word.length)}`
      case 2:
        return `${random(42 - word.length)}-${word}`
      case 3:
        return word
      case 4:
        return `${random(12)}-${word}-${random(20)}`
      default:
        return `${random(12)}_${word}_${random(20)}`
    }
  })
}

function partyLink(url: string, organisation = 'Demo Holding Realty', text = system.email.partyLink.text) {
  const values = { organisation, url, date: '12 December 2026, 10:00' }
  return partyLinkEmail({ organisation, branding: TEAL, subject: fill(system.email.partyLink.subject, values), text: fill(text, values), url })
}

function invite(url: string, organisation = 'Demo Holding Realty', text = workspace.email.invite.text) {
  const values = { organisation, role: 'Agent', url, date: '12 December 2026' }
  return memberInviteEmail({ organisation, branding: NO_BRANDING, subject: fill(workspace.email.invite.subject, values), text: fill(text, values), url })
}

describe('links in the party link and invitation emails', () => {
  it('no token stops either email, however it is made', async () => {
    const all = tokens(3000, 20261210)
    let readAsWords = 0
    const outbox = createOutboxEmailGateway()
    for (const [i, token] of all.entries()) {
      if (tippingOffWords(token.replace(/[-_]/g, ' ')).length > 0) readAsWords += 1
      const link = partyLink(`${TEST_BASE_URL}/l/${token}`)
      const invitation = invite(`${TEST_BASE_URL}/invite/${token}`)
      expect(link.text, token).toContain(token)
      expect(link.html, token).toContain(`href="${TEST_BASE_URL}/l/${token}"`)
      /* Through the one way an email reaches the provider. */
      if (i % 100 === 0) {
        await sendTemplated(outbox, { to: 'demo@identlayer.invalid', email: link, sentAt: '2026-12-10T00:00:00.000Z', idempotencyKey: `l-${i}` })
        await sendTemplated(outbox, { to: 'demo@identlayer.invalid', email: invitation, sentAt: '2026-12-10T00:00:00.000Z', idempotencyKey: `i-${i}` })
      }
    }
    /* Most tokens really do read as refused words. */
    expect(readAsWords).toBeGreaterThan(2000)
    expect((await outbox.list()).length).toBe(60)
  }, 60_000)

  it('a refused word in the template is still caught, whatever the token', () => {
    for (const token of tokens(600, 7)) {
      for (const word of ['A report exists.', 'Your file is on hold.', 'This is under investigation.']) {
        expect(() => partyLink(`${TEST_BASE_URL}/l/${token}`, 'Demo Realty', `${system.email.partyLink.text}\n\n${word}`), token).toThrow(TippingOffEmailError)
        expect(() => invite(`${TEST_BASE_URL}/invite/${token}`, 'Demo Realty', `${workspace.email.invite.text}\n\n${word}`), token).toThrow(TippingOffEmailError)
      }
      /* A word stuck to the address makes it a longer, unlisted address: refused too. */
      expect(() => partyLink(`${TEST_BASE_URL}/l/${token}`, 'Demo Realty', system.email.partyLink.text.replace('{url}', '{url}/report')), token).toThrow(TippingOffEmailError)
    }
  }, 60_000)

  it('a link that is not one of our own paths is refused', () => {
    for (const url of [`${TEST_BASE_URL}/l/abc/report`, `${TEST_BASE_URL}/l/abc?hold=1`, `${TEST_BASE_URL}/reports`, 'https://reports.demo.identlayer.test/l/abc', 'javascript:alert(1)']) {
      expect(() => partyLink(url), url).toThrow(TippingOffEmailError)
      expect(() => invite(url), url).toThrow(TippingOffEmailError)
    }
  })
})

describe('the party link use-case', () => {
  let h: Harness
  beforeEach(async () => {
    h = await seededHarness()
  })

  it('sends a link whose token reads as a refused word, checked through sendTemplated', async () => {
    /* 32 bytes whose base64url begins "-hold-STR-report-": the token the old code could not check. */
    const token = '-hold-STR-report-AAAAAAAAAAAAAAAAAAAAAAAAAA'
    const bytes = new Uint8Array(Buffer.from(token, 'base64url'))
    expect(Buffer.from(bytes).toString('base64url')).toBe(token)
    const ctx = { ...h.as('agent'), random: () => bytes }
    const issued = await issuePartyLink(ctx, { partyId: h.seed.parties.creekVistaBuyer, dealId: h.seed.deals.creekVista, email: 'buyer@demo.identlayer.invalid' })
    expect(issued.url).toBe(`${TEST_BASE_URL}/l/${token}`)
    const sent = (await h.gateways.email.list()).filter((email) => email.tag === 'party_link').at(-1)
    expect(sent?.text).toContain(issued.url)
    expect(sent?.html).toContain(`href="${issued.url}"`)
  })
  it('refuses before anything is stored when the address is not one of ours, and sends nothing', async () => {
    const ctx = { ...h.as('agent'), baseUrl: 'https://reports.demo.identlayer.test' }
    const partyId = h.seed.parties.creekVistaBuyer
    const before = await ctx.store.links.list(DEMO_REALTY, { partyId })
    const sentBefore = (await h.gateways.email.list()).length
    await expect(issuePartyLink(ctx, { partyId, dealId: h.seed.deals.creekVista, email: 'buyer@demo.identlayer.invalid' })).rejects.toBeInstanceOf(TippingOffEmailError)
    expect(await ctx.store.links.list(DEMO_REALTY, { partyId })).toEqual(before)
    expect((await h.gateways.email.list()).length).toBe(sentBefore)
  })
})
