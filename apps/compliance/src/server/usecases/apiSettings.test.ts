/** The settings side of the API (M14): what owners and admins see and do, and what everyone else does not. */
import { createApiStore } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness } from '../../test/harness'
import { buildApiCtx } from '../api/ctx'
import {
  apiAddParty,
  apiCreateDeal,
  apiDealsWithPayments,
  apiGetDeal,
  apiListDeals,
  apiSettings,
  checkWebhooksNow,
  createApiKey,
  createWebhookEndpoint,
  disableWebhookEndpoint,
  webhookEndpointsForClient,
  type ApiDeps,
} from '.'

const ORG = 'org-demo-realty'

async function setup() {
  const h = await seededHarness()
  const store = await createApiStore({ now: () => h.now })
  const sent: string[] = []
  const deps: ApiDeps = { store, mode: 'test', allowLocalWebhooks: true, send: async (request) => (sent.push(request.body), { status: 500, durationMs: 1 }) }
  return { h, store, deps, sent, client: () => buildApiCtx(h.base(), ORG) }
}

describe('apiSettings', () => {
  it('gives an owner the keys, endpoints, deliveries and calls, and everyone else nothing but the reference', async () => {
    const { h, deps } = await setup()
    await createApiKey(h.as('owner'), { name: 'Demo CRM', scopes: ['deals:read'] }, deps)
    await createWebhookEndpoint(h.as('owner'), { url: 'http://localhost:4999/x', events: ['deal.created'] }, deps)
    const owner = await apiSettings(h.as('owner'), deps)
    expect(owner.canManage).toBe(true)
    expect(owner.keys).toHaveLength(1)
    expect(owner.endpoints).toHaveLength(1)
    expect(JSON.stringify(owner)).not.toMatch(/whsec_|il_test_[A-Za-z0-9_-]{20}/)
    for (const persona of ['agent', 'officer', 'viewer'] as const) {
      expect(await apiSettings(h.as(persona), deps), persona).toEqual({ canManage: false, keys: [], endpoints: [], deliveries: [], requests: [], mode: 'test' })
    }
  })
})

describe('webhook endpoints', () => {
  it('can be turned off; waiting deliveries are then marked failed and nothing more is sent', async () => {
    const { h, deps, store, sent, client } = await setup()
    const { endpoint } = await createWebhookEndpoint(h.as('owner'), { url: 'http://localhost:4999/x', events: ['deal.created'] }, deps)
    await apiCreateDeal(client(), { type: 'sale', emirate: 'Dubai', community: 'Demo Bay', unit: '3' })
    await checkWebhooksNow(h.as('owner'), client(), deps)
    expect((await store.deliveries.list(ORG))[0]?.state).toBe('retrying')
    await expect(disableWebhookEndpoint(h.as('agent'), { endpointId: endpoint.id }, deps)).rejects.toMatchObject({ code: 'not_permitted' })
    await disableWebhookEndpoint(h.as('owner'), { endpointId: endpoint.id }, deps)
    expect((await store.deliveries.list(ORG))[0]?.state).toBe('failed')
    h.now = new Date(h.now.getTime() + 3_600_000)
    await apiCreateDeal(client(), { type: 'sale', emirate: 'Dubai', community: 'Demo Bay', unit: '4' })
    await checkWebhooksNow(h.as('owner'), client(), deps)
    expect(sent).toHaveLength(1)
    const page = await webhookEndpointsForClient(client(), {}, deps)
    expect(page.data[0]).toMatchObject({ object: 'webhook_endpoint', status: 'disabled' })
    expect(JSON.stringify(page)).not.toContain('whsec_')
  })

  it('"check now" is for an owner or admin, with the client context of the same organisation', async () => {
    const { h, deps, client } = await setup()
    await expect(checkWebhooksNow(h.as('agent'), client(), deps)).rejects.toMatchObject({ code: 'not_permitted' })
    await expect(checkWebhooksNow(h.as('owner'), h.as('owner'), deps)).rejects.toMatchObject({ code: 'not_permitted' })
    await expect(checkWebhooksNow(h.as('owner'), buildApiCtx(h.base(), 'org-demo-estates'), deps)).rejects.toMatchObject({ code: 'not_permitted' })
    expect(await checkWebhooksNow(h.as('owner'), client(), deps)).toEqual({ events: 0, tried: 0 })
  })
})

describe('the API use-cases', () => {
  it('run only as the API client, never for a signed-in person', async () => {
    const { h, deps } = await setup()
    for (const persona of ['owner', 'agent', 'officer'] as const) {
      const ctx = h.as(persona)
      await expect(apiListDeals(ctx), persona).rejects.toMatchObject({ code: 'not_permitted' })
      await expect(apiCreateDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo', unit: '1' })).rejects.toMatchObject({ code: 'not_permitted' })
      await expect(apiDealsWithPayments(ctx)).rejects.toMatchObject({ code: 'not_permitted' })
      await expect(webhookEndpointsForClient(ctx, {}, deps)).rejects.toMatchObject({ code: 'not_permitted' })
    }
  })

  it('make deals owned by the API client, which agents do not see and officers do', async () => {
    const { h, client } = await setup()
    const deal = await apiCreateDeal(client(), { type: 'purchase', emirate: 'Dubai', community: 'Demo Gate', unit: '9', reference: 'DEMO-PERMIT-9' })
    await apiAddParty(client(), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Gate' })
    expect((await apiGetDeal(client(), { dealId: deal.id })).parties).toHaveLength(1)
    const { dealListForAgent } = await import('.')
    expect((await dealListForAgent(h.as('agent'))).deals.some((row) => row.dealId === deal.id)).toBe(false)
    expect((await dealListForAgent(h.as('owner'))).deals.some((row) => row.dealId === deal.id)).toBe(true)
    await expect(apiCreateDeal(client(), { type: 'purchase', emirate: '', community: 'x', unit: '1' })).rejects.toMatchObject({ code: 'invalid_input' })
  })
})
