/**
 * Builds the context a use-case runs in. One place decides which view of the
 * store each kind of actor gets, so the app, the seed and the tests cannot
 * drift apart:
 *
 *  - a signed-in person: scopeStoreToCaller, plus maskOfficerMaterial unless
 *    they may see officer-only content of the organisation in hand;
 *  - a link holder or a system actor: scopeStoreToOrg.
 *
 * The bare store comes in as an argument. Only src/server/data.ts and the
 * seed create one.
 */
import { scopeStoreToCaller, type Caller, type Store } from '@identlayer/core'
import type { Gateways } from './gateways/types'
import { maskOfficerMaterial, scopeStoreToOrg } from './org-store'
import { createSystemPort, type SystemPort } from './system'
import { seesOfficerOnly, type Ctx, type LinkActor } from './usecases/_ctx'

export interface CtxBase {
  /** The bare store. Never handed to a use-case as it is. */
  store: Store
  gateways: Gateways
  baseUrl: string
  now: Date
  system?: SystemPort
  random?: (size: number) => Uint8Array
}

function common(base: CtxBase) {
  return {
    gateways: base.gateways,
    baseUrl: base.baseUrl,
    now: base.now,
    system: base.system ?? createSystemPort(base.store),
    ...(base.random ? { random: base.random } : {}),
  }
}

/** `orgId` is the organisation to work on. It defaults to the person's own. A managed officer passes a client. */
export function buildUserCtx(base: CtxBase, caller: Caller, orgId: string = caller.orgId): Ctx {
  const ctx: Ctx = { ...common(base), store: scopeStoreToCaller(base.store, caller), caller: { kind: 'user', ...caller }, orgId }
  if (!seesOfficerOnly(ctx)) ctx.store = maskOfficerMaterial(ctx.store)
  return ctx
}

export function buildLinkCtx(base: CtxBase, actor: LinkActor): Ctx {
  return { ...common(base), store: scopeStoreToOrg(base.store, actor.orgId), caller: actor, orgId: actor.orgId }
}

export function buildSystemCtx(base: CtxBase, orgId: string, name: string): Ctx {
  return { ...common(base), store: scopeStoreToOrg(base.store, orgId), caller: { kind: 'system', orgId, name }, orgId }
}
