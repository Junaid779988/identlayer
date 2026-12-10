/**
 * API keys, made and revoked by an owner or admin of the brokerage in
 * /app/settings/api (M14). A key is shown once, when it is made; only its
 * hash is kept. Revoking keeps the record and stops the key at once.
 */
import { API_SCOPES, generateApiKey, normaliseScopes, type ApiKeyRow, type ApiRequestRow, type ApiScope } from '@identlayer/core'
import { z } from 'zod'
import { demoDisplayName } from '../personas'
import { mayManageApi, requireApiAdmin, type ApiDeps } from './_api'
import { emit, notFound, parse, UseCaseError, type Ctx } from './_ctx'
import { deliveryView, endpointView, type WebhookDeliveryView, type WebhookEndpointView } from './apiWebhooks'
import { fill, WORDS } from './_words'

export interface ApiKeyView {
  id: string
  name: string
  prefix: string
  scopes: ApiScope[]
  createdAt: string
  /** The person who made it, by name in local mode. Null when the name is not known here. */
  createdByName: string | null
  revokedAt: string | null
  revokedByName: string | null
  lastUsedAt: string | null
}

export interface ApiRequestView {
  id: string
  method: string
  route: string
  status: number
  keyPrefix: string
  keyName: string | null
  at: string
  replayed: boolean
}

export function keyView(row: ApiKeyRow): ApiKeyView {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: [...row.scopes],
    createdAt: row.createdAt,
    createdByName: demoDisplayName(row.createdBy),
    revokedAt: row.revokedAt,
    revokedByName: row.revokedBy === null ? null : demoDisplayName(row.revokedBy),
    lastUsedAt: row.lastUsedAt,
  }
}

function requestView(row: ApiRequestRow, names: ReadonlyMap<string, string>): ApiRequestView {
  return { id: row.id, method: row.method, route: row.route, status: row.status, keyPrefix: row.keyPrefix, keyName: names.get(row.keyId) ?? null, at: row.at, replayed: row.replayed }
}

export interface ApiSettings {
  /** False for everyone but an owner or admin: they see the reference only, and none of the lists below. */
  canManage: boolean
  keys: ApiKeyView[]
  endpoints: WebhookEndpointView[]
  deliveries: WebhookDeliveryView[]
  requests: ApiRequestView[]
  /** Whether keys made here are test keys (local mode). */
  mode: ApiDeps['mode']
}

/** How many recent calls and deliveries the settings page shows. */
export const API_SETTINGS_RECENT = 50

/** Everything /app/settings/api shows. Anyone in the brokerage may open the page; only an owner or admin gets the lists. */
export async function apiSettings(ctx: Ctx, deps: ApiDeps): Promise<ApiSettings> {
  if (!(await mayManageApi(ctx))) return { canManage: false, keys: [], endpoints: [], deliveries: [], requests: [], mode: deps.mode }
  const keys = await deps.store.keys.list(ctx.orgId)
  const endpoints = await deps.store.endpoints.list(ctx.orgId)
  const urls = new Map(endpoints.map((row) => [row.id, row.url]))
  const names = new Map(keys.map((row) => [row.id, row.name]))
  const deliveries = (await deps.store.deliveries.list(ctx.orgId)).slice(0, API_SETTINGS_RECENT)
  const requests = await deps.store.requests.list(ctx.orgId, { limit: API_SETTINGS_RECENT })
  return {
    canManage: true,
    keys: keys.map(keyView),
    endpoints: endpoints.map(endpointView),
    deliveries: deliveries.map((row) => deliveryView(row, urls.get(row.endpointId) ?? null)),
    requests: requests.map((row) => requestView(row, names)),
    mode: deps.mode,
  }
}

export const createApiKeyInput = z.object({
  name: z.string().trim().min(1, WORDS.apiKeys.name).max(80, fill(WORDS.apiKeys.nameTooLong, { max: 80 })),
  scopes: z.array(z.enum(API_SCOPES)).min(1, WORDS.apiKeys.scopes).max(API_SCOPES.length),
})
export type CreateApiKeyInput = z.input<typeof createApiKeyInput>

/** Make a key. The key itself is in the answer once and never again. */
export async function createApiKey(ctx: Ctx, input: CreateApiKeyInput, deps: ApiDeps): Promise<{ key: ApiKeyView; token: string }> {
  const user = await requireApiAdmin(ctx)
  const data = parse(createApiKeyInput, input)
  const existing = await deps.store.keys.list(ctx.orgId)
  if (existing.some((row) => row.revokedAt === null && row.name.toLowerCase() === data.name.toLowerCase())) {
    throw new UseCaseError('conflict', WORDS.apiKeys.nameTaken, ['name'])
  }
  const generated = generateApiKey({ mode: deps.mode, ...(deps.random ? { random: deps.random } : {}) })
  /* One write with its event. The API's own store is a file of its own in local mode, outside the local store's transaction (open question 75 for supabase mode). */
  const row = await ctx.system.atomically(async () => {
    const inserted = await deps.store.keys.insert({
      orgId: ctx.orgId,
      name: data.name,
      prefix: generated.prefix,
      hash: generated.hash,
      scopes: normaliseScopes(data.scopes),
      mode: deps.mode,
      createdBy: user.userId,
      createdAt: ctx.now.toISOString(),
      revokedAt: null,
      revokedBy: null,
      lastUsedAt: null,
    })
    await emit(ctx, { subjectType: 'api_key', subjectId: inserted.id, kind: 'api_key.created', summary: 'API key created', payload: { keyId: inserted.id, prefix: inserted.prefix, scopes: inserted.scopes } })
    return inserted
  })
  return { key: keyView(row), token: generated.token }
}

export const revokeApiKeyInput = z.object({ keyId: z.string().min(1).max(200) })
export type RevokeApiKeyInput = z.input<typeof revokeApiKeyInput>

/** Revoke a key. It stops working at once; the record stays. Revoking twice changes nothing. */
export async function revokeApiKey(ctx: Ctx, input: RevokeApiKeyInput, deps: ApiDeps): Promise<{ key: ApiKeyView }> {
  const user = await requireApiAdmin(ctx)
  const data = parse(revokeApiKeyInput, input)
  const row = await deps.store.keys.get(ctx.orgId, data.keyId)
  if (row === null) throw notFound()
  if (row.revokedAt !== null) return { key: keyView(row) }
  const revoked = await ctx.system.atomically(async () => {
    const updated = await deps.store.keys.update(ctx.orgId, row.id, { revokedAt: ctx.now.toISOString(), revokedBy: user.userId })
    await emit(ctx, { subjectType: 'api_key', subjectId: row.id, kind: 'api_key.revoked', summary: 'API key revoked', payload: { keyId: row.id } })
    return updated
  })
  return { key: keyView(revoked) }
}
