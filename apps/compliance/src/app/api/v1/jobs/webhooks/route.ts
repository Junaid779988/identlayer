import { apiNotFound } from '@/server/api/serve'
import { jobAuthorised } from '@/server/api/jobs'
import { jobResponse, jobSecret } from '@/server/jobs/http'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET or POST /api/v1/jobs/webhooks: the scheduler's call. Needs
 * `Authorization: Bearer <IDENTLAYER_JOBS_SECRET>` (or CRON_SECRET, see
 * src/server/jobs/http.ts). Without the secret set, or with the wrong one,
 * it answers like an address that does not exist. Every call runs and is
 * logged in the job log; the answer keeps `organisations`, `events` and
 * `tried`.
 */
async function handle(request: Request): Promise<Response> {
  const secret = jobSecret()
  if (!jobAuthorised(request.headers.get('authorization'), secret)) return apiNotFound('not_found')
  return jobResponse('webhooks')
}

export async function GET(request: Request): Promise<Response> {
  return handle(request)
}

export async function POST(request: Request): Promise<Response> {
  return handle(request)
}
