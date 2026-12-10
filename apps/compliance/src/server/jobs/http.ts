/**
 * The job routes' shared answer. Server only.
 *
 * A scheduler calls GET or POST /api/v1/jobs/<job> with
 * `Authorization: Bearer <secret>`. The secret is IDENTLAYER_JOBS_SECRET, or
 * CRON_SECRET when that is unset (the name the Vercel scheduler is expected
 * to send; not checked against Vercel's documentation, question 138). With
 * no secret of at least 16 characters set, or the wrong one, the route
 * answers like an address that does not exist.
 */
import 'server-only'
import type { JobId } from '@identlayer/core'
import { getJobDeps } from './deps'
import { runJob } from './run'

export function jobSecret(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const own = env['IDENTLAYER_JOBS_SECRET']
  if (own !== undefined && own !== '') return own
  const cron = env['CRON_SECRET']
  return cron !== undefined && cron !== '' ? cron : undefined
}

/** Runs the job and answers its result: counts only, no personal data. A failed run answers 500. */
export async function jobResponse(id: JobId): Promise<Response> {
  const result = await runJob(id, await getJobDeps())
  return Response.json({ ...result.counts, job: result.job, runKey: result.runKey, status: result.status }, { status: result.status === 'failed' ? 500 : 200, headers: { 'cache-control': 'no-store' } })
}
