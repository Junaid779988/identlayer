/**
 * Every email sent in a brokerage's name carries its branding (brief 12):
 * the accent, where white text on it meets 4.5:1, and the logo as an inline
 * image, with the name in text when there is no logo that reads. The emails
 * still pass the tipping-off sweep.
 */
import { tippingOffWords } from '@identlayer/core'
import { deflateSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../../test/harness'
import { createResendEmailGateway } from '../gateways/email'
import { createMemoryJobLedger } from '../jobs/ledger'
import { createMemoryListSnapshots, PURGE_OFF, runJob } from '../jobs/run'
import { DEMO_ORGS } from '../personas'
import { issuePartyLink, uploadBrandingLogo } from '../usecases'
import { EMAIL_LOGO_CONTENT_ID, emailBranding, NO_BRANDING } from './branding'
import { agentUpdateEmail, developerFileSharedEmail, memberInviteEmail, officerReminderEmail, partyLinkHtml, sendTemplated } from './templates'

const REALTY = DEMO_ORGS.realty.id

/** A plain RGBA PNG of one colour (PNG Specification, 3rd edition, sections 5 and 11.2.1). */
function png(width: number, height: number): Uint8Array<ArrayBuffer> {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (bytes: Uint8Array) => {
    let c = 0xffffffff
    for (const byte of bytes) c = (table[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, body: Uint8Array) => {
    const out = Buffer.alloc(12 + body.length)
    out.writeUInt32BE(body.length, 0)
    out.write(type, 4, 'ascii')
    Buffer.from(body).copy(out, 8)
    out.writeUInt32BE(crc(out.subarray(4, 8 + body.length)), 8 + body.length)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  const raw = Buffer.alloc(height * (width * 4 + 1))
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) raw.set([10, 107, 94, 255], y * (width * 4 + 1) + 1 + x * 4)
  const all = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())])
  const out = new Uint8Array(all.length)
  out.set(all)
  return out
}

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const visible = (email: { subject: string; text: string; html: string }) => `${email.subject}\n${email.text}\n${email.html.replace(/<[^>]*>/g, ' ')}`

describe('emailBranding', () => {
  it('reads the accent and, once uploaded, the logo as an inline image', async () => {
    const before = await emailBranding({ system: h.system, storage: h.gateways.storage }, REALTY)
    expect(before.logo).toBeNull()
    expect((await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) })).ok).toBe(true)
    const after = await emailBranding({ system: h.system, storage: h.gateways.storage }, REALTY)
    expect(after.accent).toBe(before.accent)
    expect(after.logo?.ref).toEqual({ contentId: EMAIL_LOGO_CONTENT_ID, width: 240, height: 80 })
    expect(after.logo?.image).toMatchObject({ contentId: EMAIL_LOGO_CONTENT_ID, contentType: 'image/png' })
    expect(after.logo?.image.filename).toMatch(/^logo-[0-9a-f]{12}\.png$/)
    expect(Buffer.from(after.logo?.image.content ?? '', 'base64').subarray(1, 4).toString('ascii')).toBe('PNG')
  })

  it('falls back to no branding for an unknown organisation, and to no logo when the stored file does not read', async () => {
    expect(await emailBranding({ system: h.system, storage: h.gateways.storage }, 'org-demo-nowhere')).toEqual(NO_BRANDING)
    await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) })
    const broken = { get: async () => { throw new Error('checksum') } }
    expect((await emailBranding({ system: h.system, storage: broken }, REALTY)).logo).toBeNull()
    const failing = { publicOrganisation: async () => { throw new Error('down') } }
    expect(await emailBranding({ system: failing, storage: h.gateways.storage }, REALTY)).toEqual(NO_BRANDING)
  })
})

describe('every email in a brokerage name', () => {
  it('carries the logo by cid and the accent, still clean of tipping-off words; without a logo the name stands in text', async () => {
    await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) })
    const branding = { ...(await emailBranding({ system: h.system, storage: h.gateways.storage }, REALTY)), accent: '#0a6b5e' }
    const emails = [
      agentUpdateEmail({ organisation: 'Demo Realty', branding, baseUrl: TEST_BASE_URL, lines: [{ deal: 'Demo Marina, unit 4', status: 'cleared', linkExpired: true }] }),
      ...(['due_soon', 'due_today', 'overdue'] as const).map((stage) => officerReminderEmail({ organisation: 'Demo Realty', branding, baseUrl: TEST_BASE_URL, stage, dueOn: '2026-12-12' })),
      developerFileSharedEmail({ brokerage: 'Demo Realty', developer: 'Demo Developments', baseUrl: TEST_BASE_URL, branding }),
      memberInviteEmail({ organisation: 'Demo Realty', branding, subject: 'Join Demo Realty on identlayer', text: 'Demo Realty asked you to join as an agent.\n\nhttps://demo.identlayer.test/invite/x', url: 'https://demo.identlayer.test/invite/x' }),
    ]
    for (const email of emails) {
      expect(email.html, email.tag).toContain(`<img src="cid:${EMAIL_LOGO_CONTENT_ID}" alt="Demo Realty" width="120" height="40"`)
      expect(email.html, email.tag).toContain('background:#0a6b5e')
      expect(email.inline?.map((image) => image.contentId), email.tag).toEqual([EMAIL_LOGO_CONTENT_ID])
      expect(tippingOffWords(visible(email)), email.tag).toEqual([])
    }
    const linkHtml = partyLinkHtml({ organisation: 'Demo Realty', branding, text: 'Demo text.\n\nhttps://demo.identlayer.test/l/x', url: 'https://demo.identlayer.test/l/x' })
    expect(linkHtml).toContain(`src="cid:${EMAIL_LOGO_CONTENT_ID}"`)

    const plain = developerFileSharedEmail({ brokerage: 'Demo Realty', developer: 'Demo Developments', baseUrl: TEST_BASE_URL, branding: NO_BRANDING })
    expect(plain.html).not.toContain('<img')
    expect(plain.html).toContain('Demo Realty</p>')
    expect(plain.inline).toBeUndefined()
  })

  it('an accent white text cannot sit on is replaced by the brand action colour', () => {
    const email = officerReminderEmail({ organisation: 'Demo Realty', branding: { accent: '#ffeb3b', logo: null }, baseUrl: TEST_BASE_URL, stage: 'due_today', dueOn: '2026-12-12' })
    expect(email.html).not.toContain('#ffeb3b')
    expect(email.html).toContain('background:#2e48d6')
  })

  it('the party link email goes out with the logo inline', async () => {
    await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) })
    await issuePartyLink(h.as('agent'), { partyId: h.seed.parties.creekVistaBuyer, dealId: h.seed.deals.creekVista, email: 'buyer@demo.identlayer.invalid' })
    const sent = (await h.gateways.email.list()).filter((email) => email.tag === 'party_link').at(-1)
    expect(sent?.html).toContain(`src="cid:${EMAIL_LOGO_CONTENT_ID}"`)
    expect(sent?.inline?.map((image) => image.contentType)).toEqual(['image/png'])
  })

  it('the developer notice from the scheduled job carries the sharing brokerage\'s logo', async () => {
    await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) })
    const now = new Date(h.now.getTime() + 60_000)
    h.now = now
    h.host.setNow(now)
    await runJob('notifications', {
      store: h.host.store,
      gateways: h.gateways,
      system: h.system,
      baseUrl: TEST_BASE_URL,
      now,
      ledger: createMemoryJobLedger(),
      purge: PURGE_OFF,
      listSources: [],
      listSnapshots: createMemoryListSnapshots(),
      addressOf: async (userId) => `${userId}@demo.identlayer.invalid`,
    })
    const notices = (await h.gateways.email.list()).filter((email) => email.tag === 'developer_file_shared')
    expect(notices.length).toBeGreaterThan(0)
    for (const email of notices) {
      expect(email.html).toContain(`src="cid:${EMAIL_LOGO_CONTENT_ID}"`)
      expect(email.inline).toHaveLength(1)
    }
  })

  it('Resend gets the logo as an attachment with its content id', async () => {
    const calls: Array<{ body: string }> = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      calls.push({ body: String(init.body) })
      return new Response(JSON.stringify({ id: 'demo-email-id' }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) })
    const branding = await emailBranding({ system: h.system, storage: h.gateways.storage }, REALTY)
    const gateway = createResendEmailGateway({ RESEND_API_KEY: 're_demo_key', EMAIL_FROM: 'Demo <demo@identlayer.invalid>' } as unknown as NodeJS.ProcessEnv)
    const email = officerReminderEmail({ organisation: 'Demo Realty', branding, baseUrl: TEST_BASE_URL, stage: 'due_today', dueOn: '2026-12-12' })
    await sendTemplated(gateway, { to: 'officer@demo.identlayer.invalid', email, sentAt: '2026-12-10T00:00:00.000Z' })
    const body = JSON.parse(calls[0]?.body ?? '{}') as { attachments?: Array<Record<string, unknown>> }
    expect(body.attachments).toEqual([{ content: branding.logo?.image.content, filename: branding.logo?.image.filename, content_type: 'image/png', content_id: EMAIL_LOGO_CONTENT_ID }])
  })
})
