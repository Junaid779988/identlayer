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

/**
 * True when the request carries one of the configured job secrets (see
 * jobSecret in src/server/jobs/http.ts). Each is compared in constant time,
 * and every one is compared, so the answer's timing does not say which
 * matched. A secret under 16 characters never matches. With none set, the
 * job routes are closed.
 */
export function jobAuthorised(header: string | null, secret: string | readonly string[] | undefined): boolean {
  if (header === null || secret === undefined) return false
  const secrets = typeof secret === 'string' ? [secret] : secret
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ''), 'utf8')
  let ok = false
  for (const candidate of secrets) {
    if (candidate.length < 16) continue
    const expected = Buffer.from(candidate, 'utf8')
    if (given.length === expected.length && timingSafeEqual(given, expected)) ok = true
  }
  return ok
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
