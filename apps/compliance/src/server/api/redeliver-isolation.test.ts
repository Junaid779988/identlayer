/**
 * "Send again" on a webhook delivery (cleanup review, 11 December 2026): the
 * cleanup pass put this button under the touch-target spec, so this attacks
 * the action behind it. One brokerage's owner must not be able to resend
 * another brokerage's delivery, by its id or by a context naming the other
 * organisation, and a resend carries the stored body byte for byte, so it can
 * never pick up anything recorded on the deal since (a REAR draft included).
 */
import { createApiStore, type ApiStore } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness } from '../../test/harness'
import { createWebhookEndpoint, redeliverWebhook, type ApiDeps, type WebhookRequest } from '../usecases'

const REALTY = 'org-demo-realty'
const ESTATES = 'org-demo-estates'

async function world() {
  const h = await seededHarness()
  const store: ApiStore = await createApiStore({ now: () => h.now })
  const sent: WebhookRequest[] = []
  const deps: ApiDeps = { store, clock: () => h.now, mode: 'test', allowLocalWebhooks: true, send: async (request) => (sent.push(request), { status: 204, durationMs: 1 }) }
  const { endpoint } = await createWebhookEndpoint(h.as('owner'), { url: 'http://localhost:4999/hooks', events: ['deal.created'] }, deps)
  const at = h.now.toISOString()
  const body = JSON.stringify({ id: 'evt_demo_1', type: 'deal.created', createdAt: at, data: { deal: { id: 'DEMO-DEAL-1', status: 'with_compliance' } } })
  const delivery = await store.deliveries.insert({ orgId: REALTY, endpointId: endpoint.id, eventId: 'evt_demo_1', eventType: 'deal.created', body, createdAt: at, state: 'delivered', attempts: [], nextAttemptAt: null } as never)
  return { h, deps, sent, delivery, body }
}

describe('sending a webhook delivery again', () => {
  it('is refused to the owner of another brokerage, and sends nothing', async () => {
    const w = await world()
    const otherOwner = w.h.asUser('user-demo-estates-owner', ESTATES)
    await expect(redeliverWebhook(otherOwner, { deliveryId: w.delivery.id }, w.deps)).rejects.toMatchObject({ code: 'not_found' })
    expect(w.sent).toHaveLength(0)
  })

  it('is refused when an owner names another organisation in the context, and sends nothing', async () => {
    const w = await world()
    /* The context itself is refused (ctx-factory: a caller may act only in their own organisation unless a managed desk). */
    await expect(async () => redeliverWebhook(w.h.as('owner', ESTATES), { deliveryId: w.delivery.id }, w.deps)).rejects.toMatchObject({ code: 'not_permitted' })
    expect(w.sent).toHaveLength(0)
  })

  it('resends the stored body unchanged to the owner of the same brokerage', async () => {
    const w = await world()
    await redeliverWebhook(w.h.as('owner'), { deliveryId: w.delivery.id }, w.deps)
    expect(w.sent).toHaveLength(1)
    expect(w.sent[0]?.body).toBe(w.body)
  })
})
