/**
 * Builds the context a use-case runs in. One place decides which view of the
 * store each kind of actor gets, so the app, the seed and the tests cannot
 * drift apart:
 *
 *  - a signed-in person: scopeStoreToCaller, plus maskOfficerMaterial unless
 *    they may see officer-only content of the organisation in hand;
 *  - a link holder or a system actor: scopeStoreToOrg, then
 *    maskOfficerMaterial, always;
 *  - everyone: guardDecidedStatus, so no store handed to a use-case can mark
 *    a deal or party cleared or declined without an officer's decision;
 *  - platform staff: an emergency reader (scopeStoreToEmergencyAccess from
 *    core) for the one organisation their own live grant opens, read only;
 *  - everyone: guardAccountRecords (./account-store.ts), so nobody inside an
 *    organisation writes the platform's approval or emergency records, and
 *    nothing is written to an organisation the platform has set to read only
 *    or suspended.
 *
 * The bare store comes in as an argument. Only src/server/data.ts and the
 * seed create one.
 */
import { mayHoldEmergencyAccess, scopeStoreToCaller, scopeStoreToEmergencyAccess, type Caller, type Store } from '@identlayer/core'
import type { Gateways } from './gateways/types'
import { guardAccountRecords } from './account-store'
import { guardDecidedStatus, maskOfficerMaterial, scopeStoreToOrg } from './org-store'
import { createSystemPort, type SystemPort } from './system'
import { seesOfficerOnly, UseCaseError, type Ctx, type LinkActor, type OwnerLinksOnFirstOfficer } from './usecases/_ctx'

export interface CtxBase {
  /** The bare store. Never handed to a use-case as it is. */
  store: Store
  gateways: Gateways
  baseUrl: string
  now: Date
  system?: SystemPort
  random?: (size: number) => Uint8Array
  /** Ctx.ownerLinksOnFirstOfficer, built on the server's own store (context.ts). */
  ownerLinksOnFirstOfficer?: OwnerLinksOnFirstOfficer
}

function common(base: CtxBase) {
  return {
    gateways: base.gateways,
    baseUrl: base.baseUrl,
    now: base.now,
    system: base.system ?? createSystemPort(base.store),
    ...(base.random ? { random: base.random } : {}),
    ...(base.ownerLinksOnFirstOfficer ? { ownerLinksOnFirstOfficer: base.ownerLinksOnFirstOfficer } : {}),
  }
}

/**
 * `orgId` is the organisation to work on. It defaults to the person's own.
 * Only someone from the managed service may name another one (a client), and
 * the scoped store then checks their assignment on every call. Anyone else
 * naming another organisation is refused here, before anything is read.
 */
export function buildUserCtx(base: CtxBase, caller: Caller, orgId: string = caller.orgId): Ctx {
  if (orgId !== caller.orgId && caller.orgType !== 'managed_service') throw new UseCaseError('not_permitted', 'Not permitted')
  const ctx: Ctx = { ...common(base), store: scopeStoreToCaller(base.store, caller), caller: { kind: 'user', ...caller }, orgId }
  if (!seesOfficerOnly(ctx)) ctx.store = maskOfficerMaterial(ctx.store)
  ctx.store = guardDecidedStatus(ctx.store, base.store.decisions)
  ctx.store = guardAccountRecords(ctx.store, (id) => ctx.system.emergencyState(id))
  /*
   * Platform staff read a customer's record only under their own live
   * emergency access grant, through this reader (brief, section 5). It sits on
   * the person's own store: the bare store in local mode, the store bound to
   * them under row-level security in supabase mode. The time is the
   * request's, as for every use-case.
   */
  if (mayHoldEmergencyAccess(caller)) {
    const now = base.now
    ctx.emergencyReader = (target) => scopeStoreToEmergencyAccess(base.store, caller, target, { now: () => now })
  }
  return ctx
}

function actorStore(base: CtxBase, orgId: string, system: SystemPort): Ctx['store'] {
  return guardAccountRecords(guardDecidedStatus(maskOfficerMaterial(scopeStoreToOrg(base.store, orgId)), base.store.decisions), (id) => system.emergencyState(id))
}

export function buildLinkCtx(base: CtxBase, actor: LinkActor): Ctx {
  const shared = common(base)
  return { ...shared, store: actorStore(base, actor.orgId, shared.system), caller: actor, orgId: actor.orgId }
}

export function buildSystemCtx(base: CtxBase, orgId: string, name: string): Ctx {
  const shared = common(base)
  return { ...shared, store: actorStore(base, orgId, shared.system), caller: { kind: 'system', orgId, name }, orgId }
}
