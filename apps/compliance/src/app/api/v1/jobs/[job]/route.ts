import { jobById, type JobId } from '@identlayer/core'
import { apiNotFound } from '@/server/api/serve'
import { jobAuthorised } from '@/server/api/jobs'
import { jobResponse, jobSecret } from '@/server/jobs/http'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
/* A daily job over every organisation can take a while. */
export const maxDuration = 300

/**
 * GET or POST /api/v1/jobs/<job>: the scheduler's call for one of the jobs
 * in JOBS (packages/core/src/platform/jobs.ts): lists, rescreen, ratings, reminders,
 * links, notifications, retention. The webhook job has its own route. Needs
 * `Authorization: Bearer <secret>` (src/server/jobs/http.ts); without it, or
 * for a job that does not exist, it answers like an address that does not
 * exist. Logged and idempotent (src/server/jobs/run.ts).
 */
async function handle(request: Request, context: { params: Promise<{ job: string }> }): Promise<Response> {
  const secret = jobSecret()
  if (!jobAuthorised(request.headers.get('authorization'), secret)) return apiNotFound('not_found')
  const { job } = await context.params
  if (jobById(job) === undefined || job === 'webhooks') return apiNotFound('not_found')
  return jobResponse(job as JobId)
}

export async function GET(request: Request, context: { params: Promise<{ job: string }> }): Promise<Response> {
  return handle(request, context)
}

export async function POST(request: Request, context: { params: Promise<{ job: string }> }): Promise<Response> {
  return handle(request, context)
}
