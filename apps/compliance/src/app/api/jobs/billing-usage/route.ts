import { jobAuthorised } from '@/server/api/jobs'
import { runBillingUsageJob } from '@/server/billing-deps'
import { jobSecret } from '@/server/jobs/http'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET or POST /api/jobs/billing-usage: the scheduler's call to report overage
 * to Stripe. Needs `Authorization: Bearer <secret>`, the same secret as the
 * other jobs (`jobSecret` in src/server/jobs/http.ts: IDENTLAYER_JOBS_SECRET,
 * or CRON_SECRET when that is unset). Without a secret set, or with the wrong
 * one, it answers 404 with an empty body. Not in vercel.json: when it should
 * run is open question 131.
 */
async function handle(request: Request): Promise<Response> {
  if (!jobAuthorised(request.headers.get('authorization'), jobSecret())) return new Response(null, { status: 404 })
  return Response.json(await runBillingUsageJob(), { headers: { 'cache-control': 'no-store' } })
}

export async function GET(request: Request): Promise<Response> {
  return handle(request)
}

export async function POST(request: Request): Promise<Response> {
  return handle(request)
}
