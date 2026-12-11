/**
 * Stale pass (11 December 2026): the stale ratings job is called like every
 * other job, at /api/v1/jobs/ratings with the job secret
 * (`Authorization: Bearer <secret>`, src/server/jobs/http.ts), and answers
 * like an address that does not exist without it. The run itself is stubbed
 * here: the job's work is held by src/server/ratings-stale.test.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

const ran = vi.hoisted(() => ({ jobs: [] as string[] }))

vi.mock('@/server/jobs/http', async (importOriginal) => {
  const real = await importOriginal<typeof import('./http')>()
  return { ...real, jobResponse: async (id: string) => { ran.jobs.push(id); return Response.json({ job: id, status: 'finished' }) } }
})

const SECRET = 'demo-ratings-secret-of-24'

async function call(job: string, authorization: string | null, method: 'GET' | 'POST' = 'GET') {
  const route = await import('@/app/api/v1/jobs/[job]/route')
  const request = new Request(`https://demo.identlayer.test/api/v1/jobs/${job}`, { method, headers: authorization === null ? {} : { authorization } })
  return route[method](request, { params: Promise.resolve({ job }) })
}

afterEach(() => {
  ran.jobs = []
  vi.unstubAllEnvs()
})

describe('the ratings job route', () => {
  it('runs the ratings job with the jobs secret or the scheduler secret, by GET or POST', async () => {
    vi.stubEnv('IDENTLAYER_JOBS_SECRET', SECRET)
    expect((await call('ratings', `Bearer ${SECRET}`)).status).toBe(200)
    expect((await call('ratings', `Bearer ${SECRET}`, 'POST')).status).toBe(200)
    vi.stubEnv('IDENTLAYER_JOBS_SECRET', '')
    vi.stubEnv('CRON_SECRET', SECRET)
    expect((await call('ratings', `Bearer ${SECRET}`)).status).toBe(200)
    expect(ran.jobs).toEqual(['ratings', 'ratings', 'ratings'])
  })

  it('answers 404 and runs nothing without the secret, with a wrong one, or with none configured', async () => {
    vi.stubEnv('IDENTLAYER_JOBS_SECRET', SECRET)
    vi.stubEnv('CRON_SECRET', '')
    for (const header of [null, '', `Bearer ${SECRET.slice(0, -1)}`, `Basic ${SECRET}`]) {
      expect((await call('ratings', header)).status, String(header)).toBe(404)
    }
    vi.stubEnv('IDENTLAYER_JOBS_SECRET', '')
    expect((await call('ratings', `Bearer ${SECRET}`)).status).toBe(404)
    expect(ran.jobs).toEqual([])
  })
})
