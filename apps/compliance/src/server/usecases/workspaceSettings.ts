/**
 * Workspace settings (brief, section 7.6: "settings (branding, link
 * defaults, notifications)"): how long a new buyer link lives, which
 * scheduled emails the organisation gets, and the brokerage's logo on the
 * link pages and the buyer file.
 *
 * Who may change them: an owner or admin of the organisation, the same
 * people who may change the link colour (workspaceTeam.ts) and, in supabase
 * mode, the organisations_update policy. Everyone in the organisation may
 * read them. Every change is one write with its event.
 *
 * The bounds of the link lifetime are the product's own (core
 * workspace-settings.ts cites where they come from; open question 142). The
 * logo limits are ours too (core logo.ts).
 */
import {
  DEFAULT_NOTIFICATIONS,
  inspectLogo,
  LINK_LIFETIME_CHOICES_HOURS,
  LOGO_EXTENSION,
  LOGO_MAX_BYTES,
  LOGO_MAX_RATIO,
  LOGO_MAX_SIDE,
  LOGO_MIN_SIDE,
  NOTIFICATION_KINDS,
  resolveWorkspaceSettings,
  sha256Hex,
  type LogoRefusal,
  type NotificationKind,
  type NotificationPreferences,
  type OrgType,
  type WorkspaceSettings,
} from '@identlayer/core'
import { z } from 'zod'
import type { StorageGateway } from '../gateways/types'
import { LOGO_ZLIB } from '../logo-zlib'
import { emit, notPermitted, organisation, parse, requireUser, UseCaseError, type Ctx, type UserActor } from './_ctx'
import { WORDS } from './_words'

/** Which emails each kind of organisation can turn off. A developer gets only the note about shared files. */
export const NOTIFICATIONS_FOR: Readonly<Record<'brokerage' | 'developer', readonly NotificationKind[]>> = {
  brokerage: ['officerReminders', 'agentUpdates'],
  developer: ['developerFileShared'],
}

type SettingsOrg = 'brokerage' | 'developer'

function settingsOrgType(type: OrgType): SettingsOrg | null {
  return type === 'brokerage' || type === 'developer' ? type : null
}

function readerOf(ctx: Ctx): UserActor & { orgType: SettingsOrg } {
  const user = requireUser(ctx)
  const type = settingsOrgType(user.orgType)
  if (type === null || user.orgId !== ctx.orgId) throw notPermitted()
  return { ...user, orgType: type }
}

/* requireUser, not requireWriter: requireWriter keeps developers out of brokerage writes, and a developer owner or admin manages their own settings. The owner or admin check below keeps viewers and agents out. */
function managerOf(ctx: Ctx): UserActor & { orgType: SettingsOrg } {
  const user = requireUser(ctx)
  const type = settingsOrgType(user.orgType)
  if (type === null || user.orgId !== ctx.orgId) throw notPermitted()
  if (user.role !== 'owner' && user.role !== 'admin') throw notPermitted()
  return { ...user, orgType: type }
}

function manages(ctx: Ctx): boolean {
  const actor = ctx.caller
  return actor.kind === 'user' && actor.orgId === ctx.orgId && settingsOrgType(actor.orgType) !== null && (actor.role === 'owner' || actor.role === 'admin')
}

/* Reading ----------------------------------------------------------------- */

export interface LogoFacts {
  type: 'image/png' | 'image/jpeg'
  width: number
  height: number
}

export interface WorkspaceSettingsView extends WorkspaceSettings {
  orgType: SettingsOrg
  lifetimeChoices: readonly number[]
  /** The preferences this kind of organisation can change. */
  notificationKinds: readonly NotificationKind[]
  /** The logo on record, as checked when it is read; null when there is none or it no longer reads. */
  logo: LogoFacts | null
  logoLimits: { maxBytes: number; minSide: number; maxSide: number; maxRatio: number }
  canManage: boolean
}

export async function workspaceSettings(ctx: Ctx): Promise<WorkspaceSettingsView> {
  const user = readerOf(ctx)
  const org = await organisation(ctx)
  const settings = resolveWorkspaceSettings(org.settings)
  const logo = user.orgType === 'brokerage' ? await readLogo(ctx, ctx.orgId, org.branding.logoPath ?? null) : null
  return {
    ...settings,
    orgType: user.orgType,
    lifetimeChoices: LINK_LIFETIME_CHOICES_HOURS,
    notificationKinds: NOTIFICATIONS_FOR[user.orgType],
    logo: logo === null ? null : { type: logo.type, width: logo.width, height: logo.height },
    logoLimits: { maxBytes: LOGO_MAX_BYTES, minSide: LOGO_MIN_SIDE, maxSide: LOGO_MAX_SIDE, maxRatio: LOGO_MAX_RATIO },
    canManage: manages(ctx),
  }
}

/* Link defaults ------------------------------------------------------------ */

export const updateLinkDefaultsInput = z.object({
  linkLifetimeHours: z.number().int().refine((value) => (LINK_LIFETIME_CHOICES_HOURS as readonly number[]).includes(value), { message: WORDS.workspaceSettings.lifetime }),
})
export type UpdateLinkDefaultsInput = z.input<typeof updateLinkDefaultsInput>

/** How long a new buyer or seller link lives unless the person sending it says otherwise. Brokerages only. */
export async function updateLinkDefaults(ctx: Ctx, input: UpdateLinkDefaultsInput): Promise<{ linkLifetimeHours: number }> {
  const user = managerOf(ctx)
  if (user.orgType !== 'brokerage') throw notPermitted()
  const data = parse(updateLinkDefaultsInput, input)
  /* The setting and its event are one write, read inside it so an email preference saved at the same moment is kept. */
  await ctx.system.atomically(async () => {
    /* Supabase mode: the row is held until this write commits, so a second save waits and reads this one (hardening). */
    await ctx.system.lockOrganisation(ctx.orgId)
    const current = resolveWorkspaceSettings((await organisation(ctx)).settings)
    if (current.linkLifetimeHours === data.linkLifetimeHours) return
    await ctx.store.organisations.update(ctx.orgId, { settings: { ...current, linkLifetimeHours: data.linkLifetimeHours } })
    await emit(ctx, {
      subjectType: 'organisation',
      subjectId: ctx.orgId,
      kind: 'organisation.settings_changed',
      summary: 'Link lifetime changed',
      payload: { linkLifetimeHours: data.linkLifetimeHours, from: current.linkLifetimeHours },
    })
  })
  return { linkLifetimeHours: data.linkLifetimeHours }
}

/* Notifications -------------------------------------------------------------- */

export const updateNotificationsInput = z.object({
  officerReminders: z.boolean().optional(),
  agentUpdates: z.boolean().optional(),
  developerFileShared: z.boolean().optional(),
})
export type UpdateNotificationsInput = z.input<typeof updateNotificationsInput>

/**
 * Turn the scheduled emails on or off for the organisation. The jobs read
 * them with notificationAllowed (core), from the organisation row. Keys this
 * kind of organisation cannot change are refused.
 */
export async function updateNotificationPreferences(ctx: Ctx, input: UpdateNotificationsInput): Promise<NotificationPreferences> {
  const user = managerOf(ctx)
  const data = parse(updateNotificationsInput, input)
  const allowed = NOTIFICATIONS_FOR[user.orgType]
  const given = NOTIFICATION_KINDS.filter((kind) => data[kind] !== undefined)
  if (given.length === 0) throw new UseCaseError('invalid_input', 'Choose at least one preference')
  if (given.some((kind) => !allowed.includes(kind))) throw new UseCaseError('invalid_input', 'That preference is not for this organisation', given.filter((kind) => !allowed.includes(kind)))
  /* Read inside the write, so a link lifetime saved at the same moment is kept. */
  return ctx.system.atomically(async () => {
    await ctx.system.lockOrganisation(ctx.orgId)
    const current = resolveWorkspaceSettings((await organisation(ctx)).settings)
    const notifications: NotificationPreferences = { ...DEFAULT_NOTIFICATIONS, ...current.notifications }
    for (const kind of given) notifications[kind] = data[kind] as boolean
    const changed = given.filter((kind) => notifications[kind] !== current.notifications[kind])
    if (changed.length === 0) return notifications
    await ctx.store.organisations.update(ctx.orgId, { settings: { ...current, notifications } })
    await emit(ctx, {
      subjectType: 'organisation',
      subjectId: ctx.orgId,
      kind: 'organisation.settings_changed',
      summary: 'Email preferences changed',
      payload: { notifications, changed },
    })
    return notifications
  })
}

/* The logo ------------------------------------------------------------------ */

/** Where a logo is stored: by organisation and the hash of its bytes, so a stored logo is never replaced. */
export function logoPathFor(orgId: string, sha256: string, extension: 'png' | 'jpg'): string {
  return `branding/${orgId}/${sha256}.${extension}`
}

const LOGO_PATH = /^branding\/[A-Za-z0-9_-]{1,80}\/[0-9a-f]{64}\.(png|jpg)$/

export const uploadBrandingLogoInput = z.object({ bytes: z.instanceof(Uint8Array) })
export type UploadBrandingLogoInput = z.input<typeof uploadBrandingLogoInput>

export type LogoUploadResult = { ok: true; logo: LogoFacts } | { ok: false; reason: LogoRefusal }

/**
 * Put the brokerage's logo on its link pages and on buyer files issued from
 * now on. Files already issued keep what they were issued with. The bytes
 * are checked (type from the bytes, size, sides and shape) before anything is
 * stored; a refusal names the reason in one word the page has words for.
 */
export async function uploadBrandingLogo(ctx: Ctx, input: UploadBrandingLogoInput): Promise<LogoUploadResult> {
  const user = managerOf(ctx)
  if (user.orgType !== 'brokerage') throw notPermitted()
  const data = parse(uploadBrandingLogoInput, input)
  /* With the inflater, a PNG is decoded too, bounded by its header: a decompression bomb or broken pixel data is refused here. */
  const check = inspectLogo(data.bytes, LOGO_ZLIB)
  if (!check.ok) return { ok: false, reason: check.reason }
  const sha256 = sha256Hex(data.bytes)
  const path = logoPathFor(ctx.orgId, sha256, LOGO_EXTENSION[check.type])
  /* The stored file is addressed by its hash and put first, outside the transaction, so the row is not held during the upload and a rolled-back try leaves nothing that names it. The row is locked and read inside the write, so a colour saved at the same moment is kept. */
  await ctx.gateways.storage.put({ path, bytes: data.bytes, contentType: check.type })
  await ctx.system.atomically(async () => {
    await ctx.system.lockOrganisation(ctx.orgId)
    const org = await organisation(ctx)
    await ctx.store.organisations.update(ctx.orgId, { branding: { ...org.branding, logoPath: path } })
    await emit(ctx, {
      subjectType: 'organisation',
      subjectId: ctx.orgId,
      kind: 'organisation.logo_changed',
      summary: 'Logo changed',
      payload: { sha256, type: check.type, width: check.width, height: check.height },
    })
  })
  return { ok: true, logo: { type: check.type, width: check.width, height: check.height } }
}

/** Take the logo off the link pages and future buyer files. The stored file stays, like every other stored file. */
export async function removeBrandingLogo(ctx: Ctx): Promise<{ removed: boolean }> {
  const user = managerOf(ctx)
  if (user.orgType !== 'brokerage') throw notPermitted()
  return ctx.system.atomically(async () => {
    await ctx.system.lockOrganisation(ctx.orgId)
    const org = await organisation(ctx)
    if ((org.branding.logoPath ?? null) === null) return { removed: false }
    await ctx.store.organisations.update(ctx.orgId, { branding: { ...org.branding, logoPath: null } })
    await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'organisation.logo_removed', summary: 'Logo removed', payload: {} })
    return { removed: true }
  })
}

/** The stored logo's bytes, checked again as they are read. Null for no logo, a path not of our form, a missing file or one that no longer passes. */
async function readLogo(ctx: Ctx, orgId: string, path: string | null): Promise<(LogoFacts & { bytes: Uint8Array }) | null> {
  return readStoredLogo(ctx.gateways.storage, orgId, path)
}

/**
 * The logo at `path`, checked as it is read: under this organisation's own
 * folder, present, a PNG or JPEG within the limits, and stored under its own
 * hash. Null otherwise. For callers that hold the storage gateway without a
 * request context: the scheduled emails (../email/branding.ts).
 */
export async function readStoredLogo(storage: Pick<StorageGateway, 'get'>, orgId: string, path: string | null): Promise<(LogoFacts & { bytes: Uint8Array }) | null> {
  /* Only a path under this organisation's own folder: the row can be written around the app (organisations_update in supabase mode), and must not point at another organisation's logo. */
  if (path === null || !LOGO_PATH.test(path) || !path.startsWith(`branding/${orgId}/`)) return null
  let bytes: Uint8Array | null
  try {
    bytes = await storage.get(path)
  } catch {
    /* A file that fails its checksum or is missing is shown as no logo; the link page still opens. */
    return null
  }
  if (bytes === null) return null
  const check = inspectLogo(bytes, LOGO_ZLIB)
  if (!check.ok) return null
  if (!path.endsWith(`/${sha256Hex(bytes)}.${LOGO_EXTENSION[check.type]}`)) return null
  return { type: check.type, width: check.width, height: check.height, bytes }
}

export interface BrandingLogo extends LogoFacts {
  /** A `data:` address, so the page loads nothing from another address and the link token never leaves it. */
  src: string
  bytes: Uint8Array
}

/**
 * The logo of the organisation this context works in, for the link pages
 * and the buyer file. Anyone who may see the organisation's name may see its
 * logo: a link holder, its members and the server. Developers see it on a
 * shared file through brandingLogoOf.
 */
export async function brandingLogo(ctx: Ctx): Promise<BrandingLogo | null> {
  return brandingLogoOf(ctx, ctx.orgId)
}

/** The logo of a brokerage named by id. For the buyer file a developer reads, whose brokerage is not their own; callers have already checked the file was shared with them. */
export async function brandingLogoOf(ctx: Ctx, orgId: string): Promise<BrandingLogo | null> {
  const org = await ctx.system.publicOrganisation(orgId)
  if (org === null) return null
  const logo = await readLogo(ctx, orgId, org.logoPath)
  if (logo === null) return null
  return { ...logo, src: `data:${logo.type};base64,${Buffer.from(logo.bytes).toString('base64')}` }
}

/** How long a new link lives when the sender does not say: the organisation's setting, read on the server. */
export async function defaultLinkLifetimeHours(ctx: Ctx): Promise<number> {
  const org = await ctx.system.publicOrganisation(ctx.orgId)
  return resolveWorkspaceSettings(org?.settings).linkLifetimeHours
}

/**
 * When a link sent now would stop working, under the organisation's chosen
 * lifetime (1, 2, 3, 7 or 14 days): the instant createPartyLink would give
 * it (`ctx.now` plus the lifetime). For the send-link panel's "It works until
 * {date}", so it never names a lifetime the organisation did not choose
 * (address pass).
 */
export async function newLinkExpiresAt(ctx: Ctx): Promise<string> {
  return new Date(ctx.now.getTime() + (await defaultLinkLifetimeHours(ctx)) * 3_600_000).toISOString()
}
