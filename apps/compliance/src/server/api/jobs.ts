/**
 * The webhook job: for every brokerage with an endpoint turned on or a
 * delivery waiting, find new events and send what is due. Run by a scheduler
 * through POST /api/v1/jobs/webhooks, and after every API call for the
 * caller's own organisation. How often the scheduler runs is a deployment
 * choice (docs/API.md).
 */
import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { dispatchWebhookEvents } from '../usecases'
import { buildApiCtx } from './ctx'
import { apiCtxBase, getApiDeps } from './deps'

/** True when the request carries the job secret. With no secret set, the job route is closed. */
export function jobAuthorised(header: string | null, secret: string | undefined): boolean {
  if (secret === undefined || secret.length < 16 || header === null) return false
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ''), 'utf8')
  const expected = Buffer.from(secret, 'utf8')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export async function runWebhookJob(): Promise<{ organisations: number; events: number; tried: number }> {
  const deps = await getApiDeps()
  const base = await apiCtxBase()
  const orgs = new Set([...(await deps.store.endpoints.orgsEnabled()), ...(await deps.store.deliveries.orgsWithWork(base.now))])
  let events = 0
  let tried = 0
  let organisations = 0
  for (const orgId of orgs) {
    const system = base.system
    if (system === undefined || (await system.organisationType(orgId)) !== 'brokerage' || (await system.emergencyState(orgId)) === 'suspended') continue
    try {
      const result = await dispatchWebhookEvents(buildApiCtx(base, orgId), deps)
      events += result.events
      tried += result.tried
      organisations += 1
    } catch (error) {
      console.error('[api] webhook job failed for one organisation:', error instanceof Error ? error.name : 'unknown')
    }
  }
  return { organisations, events, tried }
}
