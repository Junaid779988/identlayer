import { apiNotFound } from '@/server/api/serve'
import { jobAuthorised, runWebhookJob } from '@/server/api/jobs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/v1/jobs/webhooks: the scheduler's call. Needs
 * `Authorization: Bearer <IDENTLAYER_JOBS_SECRET>`. Without the secret set,
 * or with the wrong one, it answers like an address that does not exist.
 */
export async function POST(request: Request): Promise<Response> {
  if (!jobAuthorised(request.headers.get('authorization'), process.env['IDENTLAYER_JOBS_SECRET'])) return apiNotFound('not_found')
  return Response.json(await runWebhookJob(), { headers: { 'cache-control': 'no-store' } })
}
