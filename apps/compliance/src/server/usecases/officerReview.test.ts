/**
 * Review of the officer pass (officer review, 10 December 2026): attacks on
 * the officer's deal page, its link panels and the branded emails. Each test
 * would fail if the hole it names were open.
 */
import { assertNoTippingOff, tippingOffWords } from '@identlayer/core'
import { deflateSync } from 'node:zlib'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../../test/harness'
import { emailBranding } from '../email/branding'
import { agentUpdateEmail, developerFileSharedEmail, officerReminderEmail } from '../email/templates'
import { DEMO_ORGS } from '../personas'
import { dealForDecision, issuePartyLink, uploadBrandingLogo, UseCaseError } from './index'

const REALTY = DEMO_ORGS.realty.id
const ESTATES = DEMO_ORGS.estates.id

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'ok'
}

/** A one-colour PNG (PNG Specification, 3rd edition, sections 5 and 11.2.1). */
function png(width: number, height: number, rgb: [number, number, number]): Uint8Array<ArrayBuffer> {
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
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) raw.set([...rgb, 255], y * (width * 4 + 1) + 1 + x * 4)
  const all = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())])
  const out = new Uint8Array(all.length)
  out.set(all)
  return out
}

describe('the deal page across organisations', () => {
  it('another brokerage officer cannot read the deal or its payment markers', async () => {
    expect(await code(dealForDecision(h.asUser('user-demo-estates-owner', ESTATES), { dealId: h.seed.deals.creekVista }))).toBe('not_found')
    /* Naming the other organisation does not help either: no context is built for it. */
    expect(await code(Promise.resolve().then(() => dealForDecision(h.asUser('user-demo-estates-owner', REALTY), { dealId: h.seed.deals.creekVista })))).toBe('not_permitted')
  })

  it('another brokerage cannot send a link to this brokerage owner or party, and writes nothing', async () => {
    const owner = (await dealForDecision(h.as('officer'), { dealId: h.seed.deals.marinaGate })).partyDetail.flatMap((party) => party.owners)[0]?.partyId ?? ''
    expect(owner).not.toBe('')
    const linksBefore = (await h.host.store.links.list(REALTY)).length
    expect(await code(issuePartyLink(h.asUser('user-demo-estates-owner', ESTATES), { partyId: owner, dealId: h.seed.deals.marinaGate }))).toBe('not_found')
    expect(await code(Promise.resolve().then(() => issuePartyLink(h.asUser('user-demo-estates-owner', REALTY), { partyId: owner, dealId: h.seed.deals.marinaGate })))).toBe('not_permitted')
    expect((await h.host.store.links.list(REALTY)).length).toBe(linksBefore)
  })

  it('an agent cannot use the console action to link an owner on a deal that is not theirs', async () => {
    const owner = (await dealForDecision(h.as('officer'), { dealId: h.seed.deals.marinaGate })).partyDetail.flatMap((party) => party.owners)[0]?.partyId ?? ''
    expect(await code(issuePartyLink(h.as('agent-2'), { partyId: owner, dealId: h.seed.deals.marinaGate }))).toBe('not_found')
  })
})

describe('branding in email across organisations', () => {
  it('a brokerage row pointing at another brokerage logo sends no logo', async () => {
    const uploaded = await uploadBrandingLogo(h.asUser('user-demo-estates-owner', ESTATES), { bytes: png(240, 80, [120, 20, 20]) })
    expect(uploaded).toMatchObject({ ok: true })
    const estates = await h.system.publicOrganisation(ESTATES)
    expect(estates?.logoPath).toMatch(/^branding\//)
    const realty = await h.system.publicOrganisation(REALTY)
    const forged = { publicOrganisation: async (orgId: string) => (orgId === REALTY && realty !== null ? { ...realty, logoPath: estates?.logoPath ?? null } : h.system.publicOrganisation(orgId)) }
    expect((await emailBranding({ system: forged, storage: h.gateways.storage }, REALTY)).logo).toBeNull()
  })
})

describe('tipping off through the branded emails', () => {
  it('every template refuses report words even when the logo is present', async () => {
    await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80, [10, 107, 94]) })
    const branding = await emailBranding({ system: h.system, storage: h.gateways.storage }, REALTY)
    expect(branding.logo).not.toBeNull()
    /* A deal label that would tell the agent about a report must stop the email, logo or not. */
    expect(() => agentUpdateEmail({ organisation: 'Demo Realty', branding, baseUrl: TEST_BASE_URL, lines: [{ deal: 'Demo Marina STR draft', status: 'cleared', linkExpired: false }] })).toThrow()
    const ok = [
      officerReminderEmail({ organisation: 'Demo Realty', branding, baseUrl: TEST_BASE_URL, stage: 'overdue', dueOn: '2026-12-12' }),
      developerFileSharedEmail({ brokerage: 'Demo Realty', developer: 'Demo Developments', baseUrl: TEST_BASE_URL, branding }),
    ]
    for (const email of ok) {
      expect(() => assertNoTippingOff(email, [])).not.toThrow()
      expect(tippingOffWords(`${email.subject}\n${email.text}`)).toEqual([])
      /* The logo travels under a name that says nothing about the brokerage or a report. */
      for (const image of email.inline ?? []) expect(image.filename).toMatch(/^logo-[0-9a-f]{12}\.(png|jpg)$/)
    }
  })
})
