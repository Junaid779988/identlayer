/**
 * Review of the workspace pass (10 December 2026): attacks on the logo, the
 * settings writes and the deal view, each kept as a test.
 */
import { deflateSync } from 'node:zlib'
import { resolveWorkspaceSettings } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { brandingLogoOf, buyerFilesForParty, createOrganisationForPlatform, issueBuyerFile, shareBuyerFile, signUpOrganisation, updateLinkDefaults, updateNotificationPreferences, uploadBrandingLogo, UseCaseError } from './index'

const REALTY = DEMO_ORGS.realty.id
const ESTATES = DEMO_ORGS.estates.id

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, body.length)
  out.set(new TextEncoder().encode(type), 4)
  out.set(body, 8)
  view.setUint32(8 + body.length, crc(out.subarray(4, 8 + body.length)))
  return out
}
/** An RGBA PNG whose IDAT inflates to `rawLength` bytes (PNG Specification, 3rd edition, sections 5 and 11.2.1). */
function png(width: number, height: number, rawLength = height * (width * 4 + 1)): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(13)
  new DataView(header.buffer).setUint32(0, width)
  new DataView(header.buffer).setUint32(4, height)
  header[8] = 8
  header[9] = 6
  const raw = new Uint8Array(rawLength)
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', new Uint8Array(deflateSync(raw, { level: 9 }))), chunk('IEND', new Uint8Array())]
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

describe('review: the logo', () => {
  it('refuses a small PNG that inflates to far more than its header promises (a decompression bomb)', async () => {
    /* 64 by 64 promises 16,448 bytes of rows; this one inflates to 64 MB from well under the 512 KB limit. */
    const bomb = png(64, 64, 64 * 1024 * 1024)
    expect(bomb.byteLength).toBeLessThan(512 * 1024)
    expect(await uploadBrandingLogo(h.as('owner'), { bytes: bomb })).toEqual({ ok: false, reason: 'unreadable' })
  })

  it('never shows one organisation the logo stored under another, whatever its row says', async () => {
    const result = await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) })
    expect(result.ok).toBe(true)
    const realty = await h.host.store.organisations.get(REALTY)
    const path = realty?.branding.logoPath ?? null
    expect(path).toMatch(new RegExp(`^branding/${REALTY}/`))
    /* In supabase mode an owner may write branding through the Data API (organisations_update); here, straight into the store. */
    const estates = await h.host.store.organisations.get(ESTATES)
    await h.host.store.organisations.update(ESTATES, { branding: { ...(estates?.branding ?? {}), logoPath: path } })
    expect(await brandingLogoOf(h.as('owner'), REALTY)).not.toBeNull()
    expect(await brandingLogoOf(h.as('owner'), ESTATES)).toBeNull()
  })
})

describe('review: settings written at the same moment', () => {
  it('keeps both changes when the link lifetime and an email preference are saved together', async () => {
    await Promise.all([updateLinkDefaults(h.as('owner'), { linkLifetimeHours: 168 }), updateNotificationPreferences(h.as('owner'), { agentUpdates: false })])
    const settings = resolveWorkspaceSettings((await h.host.store.organisations.get(REALTY))?.settings)
    expect(settings.linkLifetimeHours).toBe(168)
    expect(settings.notifications.agentUpdates).toBe(false)
  })

  it('keeps the logo when the link colour is saved at the same moment', async () => {
    const { updateBranding } = await import('./index')
    await Promise.all([uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) }), updateBranding(h.as('owner'), { accentColour: '#1F4FD1' })])
    const org = await h.host.store.organisations.get(REALTY)
    expect(org?.branding.logoPath ?? null).not.toBeNull()
    expect(org?.branding.accentColour).toBe('#1F4FD1')
  })
})

describe('review: a developer organisation anyone can sign up for', () => {
  async function code(run: () => Promise<unknown>): Promise<string> {
    try {
      await run()
      return 'ok'
    } catch (error) {
      if (error instanceof UseCaseError) return error.code
      throw error
    }
  }

  it('is not offered to a brokerage for buyer files, and cannot be shared with, until the platform team makes or confirms it', async () => {
    /* Anyone can sign up and call their organisation what they like, including the name of a real developer. */
    const { orgId: signedUp } = await signUpOrganisation(
      { system: h.system, accounts: h.gateways.accounts, now: h.now },
      { name: 'Demo Lookalike Owner', email: 'demo.lookalike@example.test', organisationName: 'Demo Creek Developments', organisationKind: 'developer' },
    )
    const { orgId: made } = await createOrganisationForPlatform(h.as('platform-admin'), { type: 'developer', name: 'Demo Towers', ownerName: 'Demo Towers Owner', ownerEmail: 'demo.towers@example.test' })
    const dealId = h.seed.deals.cleared
    const partyId = (await h.host.store.dealParties.list(REALTY, { dealId, side: 'buyer' }))[0]?.partyId
    if (partyId === undefined) throw new Error('The seed should have a buyer on the cleared deal')
    const panel = await buyerFilesForParty(h.as('officer'), { partyId })
    const offered = panel.developers.map((org) => org.id)
    expect(offered).toContain(DEMO_ORGS.developments.id)
    expect(offered).toContain(made)
    expect(offered).not.toContain(signedUp)
    const issued = await issueBuyerFile(h.as('officer'), { dealId, partyId })
    expect(await code(() => shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: signedUp }))).toBe('invalid_input')
    expect(await shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: made })).toMatchObject({ share: { toOrgId: made } })
  })
})
