import { deflateSync } from 'node:zlib'
import { createSlidingWindowRateLimiter, LINK_LIFETIME_DEFAULT_HOURS, notificationAllowed, resolveWorkspaceSettings } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  brandingLogo,
  brandingLogoOf,
  issuePartyLink,
  newLinkExpiresAt,
  openPartyLink,
  removeBrandingLogo,
  updateLinkDefaults,
  updateNotificationPreferences,
  uploadBrandingLogo,
  UseCaseError,
  workspaceSettings,
} from './index'

const REALTY = DEMO_ORGS.realty.id

async function code(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

/** A plain RGBA PNG of the given size (PNG Specification, 3rd edition, sections 5 and 11.2.1). */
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
    const out = new Uint8Array(12 + body.length)
    const view = new DataView(out.buffer)
    view.setUint32(0, body.length)
    out.set(new TextEncoder().encode(type), 4)
    out.set(body, 8)
    view.setUint32(8 + body.length, crc(out.subarray(4, 8 + body.length)))
    return out
  }
  const header = new Uint8Array(13)
  new DataView(header.buffer).setUint32(0, width)
  new DataView(header.buffer).setUint32(4, height)
  header[8] = 8
  header[9] = 6
  const raw = new Uint8Array(height * (width * 4 + 1))
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) raw.set([20, 60, 200, 255], y * (width * 4 + 1) + 1 + x * 4)
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', new Uint8Array(deflateSync(raw))), chunk('IEND', new Uint8Array())]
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

describe('link defaults', () => {
  it('starts at the 72 hour default and lets the owner choose one of the fixed lifetimes, with an event', async () => {
    expect((await workspaceSettings(h.as('owner'))).linkLifetimeHours).toBe(LINK_LIFETIME_DEFAULT_HOURS)
    expect(await updateLinkDefaults(h.as('owner'), { linkLifetimeHours: 168 })).toEqual({ linkLifetimeHours: 168 })
    expect((await workspaceSettings(h.as('officer'))).linkLifetimeHours).toBe(168)
    const events = await h.host.store.events.list({ userId: 'user-demo-owner', orgId: REALTY, role: 'owner', orgType: 'brokerage' }, REALTY)
    expect(events.filter((event) => event.kind === 'organisation.settings_changed')).toHaveLength(1)
  })

  it('refuses a lifetime outside the choices, and anyone but an owner or admin', async () => {
    expect(await code(() => updateLinkDefaults(h.as('owner'), { linkLifetimeHours: 720 }))).toBe('invalid_input')
    expect(await code(() => updateLinkDefaults(h.as('owner'), { linkLifetimeHours: 1 }))).toBe('invalid_input')
    expect(await code(() => updateLinkDefaults(h.as('agent'), { linkLifetimeHours: 48 }))).toBe('not_permitted')
    expect(await code(() => updateLinkDefaults(h.as('officer'), { linkLifetimeHours: 48 }))).toBe('not_permitted')
    expect(await code(() => updateLinkDefaults(h.as('developer-owner'), { linkLifetimeHours: 48 }))).toBe('not_permitted')
  })

  it('gives a new link the brokerage default when the sender does not set one', async () => {
    await updateLinkDefaults(h.as('owner'), { linkLifetimeHours: 24 })
    const link = await issuePartyLink(h.as('agent'), { partyId: h.seed.parties.creekVistaBuyer, dealId: h.seed.deals.creekVista })
    expect(new Date(link.expiresAt).getTime() - h.now.getTime()).toBe(24 * 3_600_000)
    const longer = await issuePartyLink(h.as('agent'), { partyId: h.seed.parties.creekVistaBuyer, dealId: h.seed.deals.creekVista, ttlHours: 48 })
    expect(new Date(longer.expiresAt).getTime() - h.now.getTime()).toBe(48 * 3_600_000)
  })

  it('names the expiry a link sent now would have, under a lifetime other than the default (address pass)', async () => {
    expect(new Date(await newLinkExpiresAt(h.as('agent'))).getTime() - h.now.getTime()).toBe(LINK_LIFETIME_DEFAULT_HOURS * 3_600_000)
    await updateLinkDefaults(h.as('owner'), { linkLifetimeHours: 336 })
    const until = await newLinkExpiresAt(h.as('agent'))
    expect(new Date(until).getTime() - h.now.getTime()).toBe(336 * 3_600_000)
    /* The same instant the link itself is given when it is sent. */
    const link = await issuePartyLink(h.as('agent'), { partyId: h.seed.parties.creekVistaBuyer, dealId: h.seed.deals.creekVista })
    expect(link.expiresAt).toBe(until)
  })
})

describe('email preferences', () => {
  it('stores the brokerage preferences on the organisation, where the jobs read them', async () => {
    await updateNotificationPreferences(h.as('owner'), { agentUpdates: false })
    const org = await h.host.store.organisations.get(REALTY)
    const settings = resolveWorkspaceSettings(org?.settings)
    expect(notificationAllowed(settings, 'agentUpdates')).toBe(false)
    expect(notificationAllowed(settings, 'officerReminders')).toBe(true)
  })

  it('refuses a preference that is not for this kind of organisation, and an empty change', async () => {
    expect(await code(() => updateNotificationPreferences(h.as('owner'), { developerFileShared: false }))).toBe('invalid_input')
    expect(await code(() => updateNotificationPreferences(h.as('owner'), {}))).toBe('invalid_input')
    expect(await code(() => updateNotificationPreferences(h.as('developer-member'), { developerFileShared: false }))).toBe('not_permitted')
    expect(await updateNotificationPreferences(h.as('developer-owner'), { developerFileShared: false })).toMatchObject({ developerFileShared: false })
  })
})

describe('brokerage logo', () => {
  it('stores a checked logo through the storage gateway and shows it to a link holder', async () => {
    const result = await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) })
    expect(result).toEqual({ ok: true, logo: { type: 'image/png', width: 240, height: 80 } })
    expect((await workspaceSettings(h.as('agent'))).logo).toEqual({ type: 'image/png', width: 240, height: 80 })
    const limiter = createSlidingWindowRateLimiter({ limit: 50, windowMs: 60_000, now: () => h.now.getTime() })
    const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token: h.seed.openLink.token, clientKey: 'test' })
    if (!opened.ok) throw new Error(opened.reason)
    const shown = await brandingLogo(h.viaLink(opened.actor))
    expect(shown?.src.startsWith('data:image/png;base64,')).toBe(true)
    expect(await brandingLogoOf(h.as('developer-owner'), REALTY)).not.toBeNull()
  })

  it('refuses a logo too small, the wrong shape or not an image, and stores nothing', async () => {
    expect(await uploadBrandingLogo(h.as('owner'), { bytes: png(32, 32) })).toEqual({ ok: false, reason: 'too_small' })
    expect(await uploadBrandingLogo(h.as('owner'), { bytes: png(1400, 100) })).toEqual({ ok: false, reason: 'shape' })
    expect(await uploadBrandingLogo(h.as('owner'), { bytes: new Uint8Array(new TextEncoder().encode('<svg></svg>')) })).toEqual({ ok: false, reason: 'type' })
    expect(await brandingLogo(h.as('owner'))).toBeNull()
    expect(await code(() => uploadBrandingLogo(h.as('agent'), { bytes: png(240, 80) }))).toBe('not_permitted')
  })

  it('takes the logo off with an event, keeping the stored file', async () => {
    await uploadBrandingLogo(h.as('owner'), { bytes: png(240, 80) })
    expect(await removeBrandingLogo(h.as('owner'))).toEqual({ removed: true })
    expect(await brandingLogo(h.as('owner'))).toBeNull()
    expect(await removeBrandingLogo(h.as('owner'))).toEqual({ removed: false })
  })
})
