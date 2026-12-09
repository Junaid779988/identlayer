'use server'

import { getTranslations } from 'next-intl/server'
import { plural } from '@/i18n/format'
import { getApiClientContext, getApiDeps } from '@/server/api/deps'
import { runAction } from '@/server/action'
import {
  checkWebhooksNow,
  createApiKey,
  createWebhookEndpoint,
  disableWebhookEndpoint,
  redeliverWebhook,
  revokeApiKey,
  type CreateApiKeyInput,
  type CreateWebhookEndpointInput,
} from '@/server/usecases'

const PAGE = '/app/settings/api'

/** "Make key". The input is checked by the use-case's schema; the cast only names its type. The key itself is in the answer once and never again. */
export async function createApiKeyAction(input: { name: string; scopes: string[] }) {
  return runAction({ surface: 'workspace', revalidate: [PAGE] }, async (ctx) => {
    const made = await createApiKey(ctx, input as CreateApiKeyInput, await getApiDeps())
    return { id: made.key.id, token: made.token }
  })
}

export async function revokeApiKeyAction(keyId: string) {
  return runAction({ surface: 'workspace', revalidate: [PAGE] }, async (ctx) => {
    await revokeApiKey(ctx, { keyId }, await getApiDeps())
    return { keyId }
  })
}

/** "Add endpoint". The signing secret is in the answer once and never again. */
export async function createWebhookEndpointAction(input: { url: string; events: string[]; description: string | null }) {
  return runAction({ surface: 'workspace', revalidate: [PAGE] }, async (ctx) => {
    const made = await createWebhookEndpoint(ctx, input as CreateWebhookEndpointInput, await getApiDeps())
    return { id: made.endpoint.id, secret: made.secret }
  })
}

export async function disableWebhookEndpointAction(endpointId: string) {
  return runAction({ surface: 'workspace', revalidate: [PAGE] }, async (ctx) => {
    await disableWebhookEndpoint(ctx, { endpointId }, await getApiDeps())
    return { endpointId }
  })
}

export async function redeliverWebhookAction(deliveryId: string) {
  return runAction({ surface: 'workspace', revalidate: [PAGE] }, async (ctx) => {
    const { delivery } = await redeliverWebhook(ctx, { deliveryId }, await getApiDeps())
    return { state: delivery.state }
  })
}

/** "Check for new events": the same dispatch the API runs after each call. */
export async function checkWebhooksNowAction() {
  return runAction({ surface: 'workspace', revalidate: [PAGE] }, async (ctx) => {
    const { events } = await checkWebhooksNow(ctx, await getApiClientContext(ctx.orgId), await getApiDeps())
    const t = await getTranslations('api')
    return { events, message: t('webhooks.checked', plural(events)) }
  })
}
