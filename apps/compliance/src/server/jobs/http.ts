/**
 * The job routes' shared answer. Server only.
 *
 * A scheduler calls GET or POST /api/v1/jobs/<job> with
 * `Authorization: Bearer <secret>`. Either configured secret is accepted:
 * IDENTLAYER_JOBS_SECRET (ours, for any scheduler) and CRON_SECRET (the name
 * the Vercel scheduler is expected to send; not checked against Vercel's
 * documentation, question 138). Setting one never makes the other refused:
 * before the hardening pass of 10 December 2026, setting
 * IDENTLAYER_JOBS_SECRET silently turned away a scheduler sending
 * CRON_SECRET. A secret under 16 characters is ignored. With neither set, or
 * the wrong one, the route answers like an address that does not exist.
 */
import 'server-only'
import type { JobId } from '@identlayer/core'
import { getJobDeps } from './deps'
import { runJob } from './run'

/** Every configured jobs secret, ours first. Empty when none is set. */
export function jobSecret(env: NodeJS.ProcessEnv = process.env): string[] {
  const secrets: string[] = []
  for (const name of ['IDENTLAYER_JOBS_SECRET', 'CRON_SECRET']) {
    const value = env[name]
    if (value !== undefined && value !== '' && !secrets.includes(value)) secrets.push(value)
  }
  return secrets
}

/** Runs the job and answers its result: counts only, no personal data. A failed run answers 500. */
export async function jobResponse(id: JobId): Promise<Response> {
  const result = await runJob(id, await getJobDeps())
  return Response.json({ ...result.counts, job: result.job, runKey: result.runKey, status: result.status }, { status: result.status === 'failed' ? 500 : 200, headers: { 'cache-control': 'no-store' } })
}
