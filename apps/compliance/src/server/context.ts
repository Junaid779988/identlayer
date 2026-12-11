/**
 * How pages and server actions reach data. They never touch the store: they
 * ask for a context and pass it to a use-case.
 *
 *   const ctx = await getContext('console')
 *   const queue = await queueForOfficer(ctx)
 *
 * getContext() runs the surface's gate first. A layout has usually shown the
 * right page already for a signed-out or wrong-role visitor, so here a
 * refusal is an error: it means a page or action was reached around its
 * layout, and it must not run.
 */
import 'server-only'
import { createMemorySeenStore, createSlidingWindowRateLimiter, emergencyAllows, type AnyRateLimiter, type SectorPackId, type RateLimiter, type WebhookSeenStore } from '@identlayer/core'
import { createPostgresRateLimiter, withLocalFallback } from '@identlayer/db'
import { headers } from 'next/headers'
import type { SessionUser, SurfaceId } from './access'
import { READ_ONLY_REFUSAL } from './account-store'
import { getSupabasePersonStore, getSupabaseSystemOptions } from './auth/database'
import { buildLinkCtx, buildSystemCtx, buildUserCtx, type CtxBase } from './ctx-factory'
import { getStore } from './data'
import { clientAddressFrom, clientAddressSource } from './client-address'
import { baseUrl, dataMode } from './env'
import { getGateways, getOutbox, type StoredEmail } from './gateways'
import { officersOf, ownerLinksOnFirstOfficer } from './jobs/run'
import { requireRole } from './session'
import { createSystemPort, type SystemPort } from './system'
import { doorLimitFor } from './test-door-limit'
import { createPostgresSeenStore } from './webhooks/seen-store'
import { SUMSUB_WEBHOOK_ACTOR, sumsubSandboxOnly, type SumsubWebhookDeps } from './webhooks/sumsub'
import { throughDoor } from './usecases/_door'
import { linkSectorOf, linkStatusForHolder, localAccountsForSignIn, openPartyLink, publicFileCheck, UseCaseError, type Ctx, type InvitationDeps, type InvitationDoor, type SignUpDeps, type RequestWalkthroughDeps, type PublicFileCheck, type PublicFileCheckInput, type LinkStatusView } from './usecases'

async function base(): Promise<CtxBase> {
  const store = await getStore()
  return { store, gateways: getGateways(), baseUrl: baseUrl(), now: new Date(), system: createSystemPort(store, dataMode() === 'supabase' ? getSupabaseSystemOptions() : {}) }
}

/**
 * The base for a signed-in person. In `supabase` mode their store is bound to
 * them: every statement runs as that person, with their session's assurance
 * level, under row-level security (./auth/bound-store.ts). The system port
 * stays on the server's own identity. Local mode is unchanged.
 */
async function personBase(user: SessionUser): Promise<CtxBase> {
  const shared = await base()
  /*
   * The deferred owner link reconcile when a first officer is named (gaps pass): on the server's
   * own store and system port, as the daily job runs it, never on the person's store.
   */
  const ownerLinks = ownerLinksOnFirstOfficer({ store: shared.store, gateways: shared.gateways, system: shared.system ?? createSystemPort(shared.store), baseUrl: shared.baseUrl, now: shared.now })
  if (dataMode() !== 'supabase') return { ...shared, ownerLinksOnFirstOfficer: ownerLinks }
  return { ...shared, store: getSupabasePersonStore({ userId: user.userId, aal: user.aal }), ownerLinksOnFirstOfficer: ownerLinks }
}

/**
 * The context for a signed-in person on a surface, for server actions
 * (through runAction). Pages use getPageContext() below. `orgId` is for the managed
 * desk, where an officer works on a client: the scoped store refuses any
 * organisation they are not assigned to.
 */
export async function getContext(surface: SurfaceId, options: { orgId?: string } = {}): Promise<Ctx> {
  const gate = await requireRole(surface)
  if (!gate.ok) throw new UseCaseError('not_permitted', 'Not permitted')
  const { userId, orgId, role, orgType } = gate.user
  /* Only the desk works on another organisation. Every other surface is the person's own, whatever was passed. */
  const ctx = buildUserCtx(await personBase(gate.user), { userId, orgId, role, orgType }, surface === 'desk' ? options.orgId : undefined)
  await refuseInEmergency(ctx, 'write')
  return ctx
}

/**
 * The platform team's emergency switch (/admin/emergency). A suspended
 * organisation can neither read nor act; a read-only one can read and not
 * act. Checked for the person's own organisation and for the one in hand.
 */
async function refuseInEmergency(ctx: Ctx, access: 'read' | 'write'): Promise<void> {
  for (const id of new Set([ctx.caller.kind === 'user' ? ctx.caller.orgId : ctx.orgId, ctx.orgId])) {
    const state = await ctx.system.emergencyState(id)
    if (emergencyAllows(state, access)) continue
    if (state === 'read_only') throw new UseCaseError('blocked', 'Read only', [READ_ONLY_REFUSAL])
    throw new UseCaseError('not_permitted', 'Not permitted')
  }
}

/**
 * Whether the platform team has suspended the person's own organisation. For
 * the surface frame, which shows a calm "paused" page instead of an empty one.
 * Says nothing else about the organisation.
 */
export async function isOwnOrganisationSuspended(user: SessionUser): Promise<boolean> {
  const shared = await base()
  return (await (shared.system ?? createSystemPort(shared.store)).emergencyState(user.orgId)) === 'suspended'
}

/**
 * What a page calls. The context and the signed-in person, or null when the
 * surface's gate does not pass.
 *
 * Every page must gate itself this way and return null on null. The layout's
 * gate is NOT enough: Next renders a page even when its layout decides not to
 * show it, and sends what the page rendered to the browser inside the
 * document's data. A page that trusted its layout would hand its content to
 * whoever the layout turned away. A test (boundaries.test.ts) fails for a
 * page under a surface that does not call this.
 */
export async function getPageContext(surface: SurfaceId, options: { orgId?: string } = {}): Promise<{ ctx: Ctx; user: SessionUser } | null> {
  const gate = await requireRole(surface)
  if (!gate.ok) return null
  const { userId, orgId, role, orgType } = gate.user
  try {
    const ctx = buildUserCtx(await personBase(gate.user), { userId, orgId, role, orgType }, surface === 'desk' ? options.orgId : undefined)
    await refuseInEmergency(ctx, 'read')
    return { ctx, user: gate.user }
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'not_permitted') return null
    throw error
  }
}

/**
 * A limiter for one public door: in supabase mode counted in the database and
 * shared by every server instance (app.rate_limit_hit, open question 78),
 * with this process's own count if the database cannot be reached; in local
 * mode per process only (one process, demo data).
 */
const limiterSlot = globalThis as unknown as { __identlayerLimiters?: Map<string, { local: RateLimiter; shared?: AnyRateLimiter }> }
function doorLimiter(scope: 'link_address' | 'link_unknown' | 'link_row' | 'link_organisation' | 'file_check' | 'walkthrough_address' | 'walkthrough_everyone' | 'invite_address' | 'invite_everyone' | 'file_check_everyone', limit: number): AnyRateLimiter {
  const all = (limiterSlot.__identlayerLimiters ??= new Map())
  let entry = all.get(scope)
  if (entry === undefined) {
    entry = { local: createSlidingWindowRateLimiter({ limit: doorLimitFor(scope, limit), windowMs: 60_000, now: Date.now }) }
    all.set(scope, entry)
  }
  if (dataMode() !== 'supabase') return entry.local
  entry.shared ??= withLocalFallback(createPostgresRateLimiter(async () => (await import('./auth/database')).getSupabaseSqlClient(), { scope, limit, windowMs: 60_000 }), entry.local, scope)
  return entry.shared
}
/**
 * Public party links (openPartyLink; doors pass, 11 December 2026). Our
 * numbers, not a rule (question 155):
 *  - `link_address`: 20 tries a minute per client address, only when an
 *    address is trusted (IDENTLAYER_CLIENT_IP_HEADER; question 296).
 *  - `link_unknown`: 600 a minute for everyone together, for tokens that
 *    open nothing (made up, expired, used, other purpose), which then also
 *    count per token under `link_row`, never per organisation. Until the
 *    doors pass this one counted every try as `link_everyone`, so with no
 *    address trusted one caller could close every buyer's link with made-up
 *    tokens.
 *  - `link_row`: 60 a minute per token (keyed by its hash, for a real link
 *    its row's unique key), which needs no address. A buyer's
 *    page, each step's action and each upload is one try (the flow does not
 *    poll); we expect a busy minute to stay under the per-address 20, and
 *    60 leaves room for two people working on one company's link at once.
 *  - `link_organisation`: 600 a minute per organisation, for tries on its
 *    real links, so one organisation's traffic never closes another's.
 *    Filling it needs at least ten of its own links at their own limit.
 */
const linkLimiter = (): AnyRateLimiter => doorLimiter('link_address', 20)
const unknownLinkLimiter = (): AnyRateLimiter => doorLimiter('link_unknown', 600)
const linkRowLimiter = (): AnyRateLimiter => doorLimiter('link_row', 60)
const linkOrganisationLimiter = (): AnyRateLimiter => doorLimiter('link_organisation', 600)
/** What a party link page or action counts with: every limit above. */
const partyLinkLimits = () => ({ rateLimiter: linkLimiter(), globalRateLimiter: unknownLinkLimiter(), linkRateLimiter: linkRowLimiter(), organisationRateLimiter: linkOrganisationLimiter() })

/**
 * The walkthrough forms (/contact and /coming-next, one count for both: they
 * send to the same inbox): 60 a minute for everyone together, always, and 5
 * a minute per address only when an address is trusted
 * (IDENTLAYER_CLIENT_IP_HEADER, ./client-address.ts, question 296; unset by
 * default, so only the 60 counts). Each try may send an email, so lower than
 * the link's. Our numbers, not a rule (question 155; brief 16).
 */
const walkthroughLimiter = (): AnyRateLimiter => doorLimiter('walkthrough_address', 5)
const globalWalkthroughLimiter = (): AnyRateLimiter => doorLimiter('walkthrough_everyone', 60)
/**
 * Invitation tokens (/invite/[token] and its two actions): 600 a minute for
 * everyone together, always, and 20 a minute per address only when an
 * address is trusted (as above; unset by default, so only the 600 counts).
 * Ours, not a rule (question 155).
 */
const inviteLimiter = (): AnyRateLimiter => doorLimiter('invite_address', 20)
const globalInviteLimiter = (): AnyRateLimiter => doorLimiter('invite_everyone', 600)

/**
 * The client address every public door counts by (address pass): only from
 * the header the owner names for their host (IDENTLAYER_CLIENT_IP_HEADER,
 * ./client-address.ts, question 296), else null. With null a door counts no
 * per-address limit, only its limits that need no address, which no header a
 * caller writes can get around: for everyone together, and for the party
 * link per link and per organisation. The one place a door reads an address.
 */
async function clientAddress(): Promise<string | null> {
  return clientAddressFrom(await headers(), clientAddressSource())
}

export type LinkContext = { ok: true; ctx: Ctx; expiresAt: string } | { ok: false; reason: 'unavailable' | 'rate_limited' }

/** The context for the holder of a party link, or the one refusal a link page shows. */
export async function getLinkContext(token: string): Promise<LinkContext> {
  const shared = await base()
  const opened = await openPartyLink(
    { system: shared.system ?? createSystemPort(shared.store), now: shared.now, ...partyLinkLimits() },
    { token, clientKey: await clientAddress() },
  )
  if (!opened.ok) return opened
  /* A suspended organisation's links do not open. The holder reads the same calm page as for any link that does not open. */
  if ((await (shared.system ?? createSystemPort(shared.store)).emergencyState(opened.actor.orgId)) === 'suspended') return { ok: false, reason: 'unavailable' }
  return { ok: true, ctx: buildLinkCtx(shared, opened.actor), expiresAt: opened.expiresAt }
}

export type LinkPage =
  | { kind: 'flow'; ctx: Ctx; expiresAt: string }
  /** A used link before it expires: the status page's view only. No context leaves this file for a used link, so nothing else can be done with it. */
  | { kind: 'status'; status: LinkStatusView; expiresAt: string; /** The organisation's sector pack, for the page's words (sector pass). */ packId: SectorPackId }
  | { kind: 'closed'; reason: 'unavailable' | 'rate_limited' }

/**
 * For the link page only: an unused link opens the flow, a used one that has
 * not expired opens the status page (open question 164), anything else the
 * calm page. One rate limit hit, as for getLinkContext.
 */
export async function openLinkPage(token: string): Promise<LinkPage> {
  const shared = await base()
  const opened = await openPartyLink(
    { system: shared.system ?? createSystemPort(shared.store), now: shared.now, ...partyLinkLimits() },
    { token, clientKey: await clientAddress() },
    { allowUsed: true },
  )
  if (!opened.ok) return { kind: 'closed', reason: opened.reason }
  if ((await (shared.system ?? createSystemPort(shared.store)).emergencyState(opened.actor.orgId)) === 'suspended') return { kind: 'closed', reason: 'unavailable' }
  const ctx = buildLinkCtx(shared, opened.actor)
  if (!opened.used) return { kind: 'flow', ctx, expiresAt: opened.expiresAt }
  const status = await linkStatusForHolder(ctx).catch(() => null)
  if (status === null) return { kind: 'closed', reason: 'unavailable' }
  const packId = await linkSectorOf(ctx).catch(() => null)
  return packId === null ? { kind: 'closed', reason: 'unavailable' } : { kind: 'status', status, expiresAt: opened.expiresAt, packId }
}

/** The context for a webhook or a job acting inside one organisation. */
export async function getSystemContext(orgId: string, name: string): Promise<Ctx> {
  return buildSystemCtx(await base(), orgId, name)
}

/** Public file checks: 300 a minute for everyone together (address pass), always, and 30 a minute per address only when an address is trusted (unset by default, so only the 300 counts). Our numbers, not a rule (question 155). */
const fileCheckLimiter = (): AnyRateLimiter => doorLimiter('file_check', 30)
const globalFileCheckLimiter = (): AnyRateLimiter => doorLimiter('file_check_everyone', 300)

/**
 * For the public page /f/[fileNumber]: whether a buyer file with this number
 * was issued and still matches its record. Nobody is signed in, so it runs on
 * the system port and storage alone, and returns no personal data.
 */
export async function checkFilePublicly(input: PublicFileCheckInput): Promise<PublicFileCheck | { state: 'rate_limited' }> {
  if (!(await throughDoor({ rateLimiter: fileCheckLimiter(), globalRateLimiter: globalFileCheckLimiter(), clientKey: await clientAddress() }))) return { state: 'rate_limited' }
  const shared = await base()
  return publicFileCheck({ system: shared.system ?? createSystemPort(shared.store), storage: shared.gateways.storage }, input)
}

/** For the status page: how many organisations there are and whether every event chain still verifies. Nothing else. */
export async function getHealth(): Promise<{ organisations: number; eventChainsOk: boolean }> {
  const shared = await base()
  return (shared.system ?? createSystemPort(shared.store)).health()
}

/** For the status page: which mode the app runs in and whether the gateways are the demo ones. No secrets, no data. */
export function getSystemStatus(): { mode: 'local' | 'supabase'; identitySimulated: boolean; emailOutbox: boolean } {
  return { mode: dataMode(), identitySimulated: getGateways().identity.simulated, emailOutbox: getOutbox() !== null }
}

/** For /dev/outbox: the emails held locally, newest first, or null outside local mode. */
export async function listOutbox(): Promise<StoredEmail[] | null> {
  const outbox = getOutbox()
  if (outbox === null) return null
  return [...(await outbox.list())].reverse()
}

/**
 * What the Sumsub webhook route needs. The seen-store is the database table
 * `app.webhook_deliveries_seen` in supabase mode (./webhooks/seen-store.ts),
 * so a duplicate is dropped across instances and restarts; in local mode it
 * lives in memory: one process, demo data.
 */
const seenSlot = globalThis as unknown as { __identlayerWebhookSeen?: WebhookSeenStore }
export async function getSumsubWebhookDeps(env: NodeJS.ProcessEnv = process.env): Promise<SumsubWebhookDeps> {
  const shared = await base()
  seenSlot.__identlayerWebhookSeen ??=
    dataMode() === 'supabase' ? createPostgresSeenStore(async () => (await import('./auth/database')).getSupabaseSqlClient(env), 'sumsub') : createMemorySeenStore()
  return {
    secretKey: env['SUMSUB_WEBHOOK_SECRET'],
    seenStore: seenSlot.__identlayerWebhookSeen,
    system: shared.system ?? createSystemPort(shared.store),
    contextFor: (orgId) => getSystemContext(orgId, SUMSUB_WEBHOOK_ACTOR),
    refuseTestEvents: env['NODE_ENV'] === 'production' && dataMode() !== 'local',
    sandboxOnly: sumsubSandboxOnly(env),
    allowLegacySha1: env['SUMSUB_WEBHOOK_ALLOW_LEGACY_SHA1'] === 'true',
    /* companyStructureChanged: whether there is an officer to read and write the record as (officersOf: who may decide now, core decidersOf, the set the system port reads as). */
    officerExists: async (orgId) => (await officersOf({ store: shared.store }, orgId)).length > 0,
  }
}

/** For the sign-up page: what creating an organisation needs, before anyone is signed in. */
export async function getSignUpDeps(): Promise<SignUpDeps> {
  const shared = await base()
  return { system: shared.system ?? createSystemPort(shared.store), accounts: shared.gateways.accounts, now: shared.now }
}

/**
 * For "Request a walkthrough" on the marketing site. Where requests go is not
 * decided (open question 66): `IDENTLAYER_WALKTHROUGH_TO` names an inbox; in
 * local mode they go to a reserved `.invalid` address; elsewhere nowhere.
 */
export async function getWalkthroughDeps(): Promise<RequestWalkthroughDeps> {
  const configured = process.env['IDENTLAYER_WALKTHROUGH_TO']
  const to = configured !== undefined && configured.trim() !== '' ? configured.trim() : dataMode() === 'local' ? 'walkthrough-requests@identlayer.invalid' : null
  return { email: getGateways().email, to, now: new Date(), door: { rateLimiter: walkthroughLimiter(), globalRateLimiter: globalWalkthroughLimiter(), clientKey: await clientAddress() } }
}

/** For the local sign-in page: accounts made on this computer, by name and organisation. Empty outside local mode. */
export async function getLocalAccounts(): Promise<Array<{ userId: string; displayName: string; orgName: string }>> {
  const shared = await base()
  const system = shared.system ?? createSystemPort(shared.store)
  return localAccountsForSignIn({ accounts: shared.gateways.accounts, organisationName: async (orgId) => (await system.publicOrganisation(orgId))?.name ?? null })
}

/** Whether a local account exists, for the sign-in action. Never true for a demo persona. */
export async function localAccountExists(userId: string): Promise<boolean> {
  if (dataMode() !== 'local' || !userId.startsWith('user-local-')) return false
  return (await getGateways().accounts.get(userId)) !== null
}

/** For "I lost my authenticator app" on the second-factor page (requestSecondFactorResetAction). */
export async function getSecondFactorResetDeps(): Promise<{ system: Pick<SystemPort, 'requestSecondFactorReset'>; now: Date }> {
  const shared = await base()
  return { system: shared.system ?? createSystemPort(shared.store), now: shared.now }
}

/** For the invitation page: nobody may be signed in yet, so there is no Ctx (like sign-up). */
export async function getInvitationDeps(): Promise<InvitationDeps & InvitationDoor> {
  const shared = await base()
  return {
    system: shared.system ?? createSystemPort(shared.store),
    accounts: shared.gateways.accounts,
    now: shared.now,
    door: { rateLimiter: inviteLimiter(), globalRateLimiter: globalInviteLimiter(), clientKey: await clientAddress() },
  }
}
