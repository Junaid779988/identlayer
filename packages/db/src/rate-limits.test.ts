/**
 * Shared rate limits (20261210254100_shared_rate_limits.sql, open question
 * 78): two limiters on one database, as two server instances, share one
 * count; hits at once are counted once each; refused hits are not counted;
 * keys are stored hashed; nobody signed in reaches the table or the function.
 * On PGlite with every migration, and on a real server when
 * IDENTLAYER_TEST_DATABASE_URL is set (where the hits at once really are).
 */
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPostgresRateLimiter, withLocalFallback } from './rate-limits'
import { sqlState } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    beforeEach(async () => {
      db = await open()
    })
    afterEach(async () => {
      await db.close()
    })

    it('two instances share one count, and a refused hit is not counted', async () => {
      const first = createPostgresRateLimiter(() => db.client, { scope: 'link_address', limit: 5, windowMs: 60_000 })
      const second = createPostgresRateLimiter(() => db.client, { scope: 'link_address', limit: 5, windowMs: 60_000 })
      const answers = []
      for (let n = 0; n < 4; n += 1) answers.push(await (n % 2 === 0 ? first : second).hit('203.0.113.7'))
      expect(answers.map((answer) => answer.allowed)).toEqual([true, true, true, true])
      expect((await second.hit('203.0.113.7')).allowed).toBe(true)
      const refused = await first.hit('203.0.113.7')
      expect(refused).toMatchObject({ allowed: false, remaining: 0 })
      expect(refused.resetAt).toBeGreaterThan(Date.now())
      expect((await second.hit('203.0.113.7')).allowed).toBe(false)
      /* Another key, and the same key in another scope, have their own counts. */
      expect((await first.hit('203.0.113.8')).allowed).toBe(true)
      expect((await createPostgresRateLimiter(() => db.client, { scope: 'file_check', limit: 5, windowMs: 60_000 }).hit('203.0.113.7')).allowed).toBe(true)
      const rows = await db.superuser(`select scope, key_hash, hits from app.rate_limit_windows where scope = 'link_address' order by hits desc`)
      expect(rows[0]).toMatchObject({ hits: 5 })
      expect(JSON.stringify(rows)).not.toContain('203.0.113')
      for (const row of rows) expect(String(row['key_hash'])).toMatch(/^[0-9a-f]{64}$/)
    })

    it('hits at once on one key let exactly the limit through', async () => {
      const limiter = createPostgresRateLimiter(() => db.client, { scope: 'api_key', limit: 20, windowMs: 60_000 })
      const answers = await Promise.all(Array.from({ length: 30 }, () => limiter.hit('key-demo')))
      expect(answers.filter((answer) => answer.allowed)).toHaveLength(20)
    })

    it('nobody signed in reads the counts or runs the function', async () => {
      await createPostgresRateLimiter(() => db.client, { scope: 'api_key', limit: 2, windowMs: 60_000 }).hit('key-demo')
      for (const role of ['authenticated', 'anon']) {
        const as = (sql: string) =>
          db.client.transaction(async (tx) => {
            await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', $2::text, true)`, [JSON.stringify({ role }), role])
            return tx.query(sql)
          })
        const code = async (work: Promise<unknown>) => work.then(() => 'ok', (error: unknown) => sqlState(error))
        expect(await code(as(`select * from app.rate_limit_windows`))).toBe('42501')
        expect(await code(as(`select * from app.rate_limit_hit('api_key', repeat('a', 64), 1000, 60000)`))).toBe('42501')
      }
    })

    it('refuses a bad scope, key or window', async () => {
      const call = (scope: string, key: string, limit: number, ms: number) =>
        db.client
          .transaction(async (tx) => {
            await tx.query(`select set_config('role', 'service_role', true)`)
            return tx.query(`select * from app.rate_limit_hit($1::text, $2::text, $3::text::integer, $4::text::integer)`, [scope, key, String(limit), String(ms)])
          })
          .then(() => 'ok', (error: unknown) => sqlState(error))
      expect(await call('Bad Scope', 'a'.repeat(64), 1, 60_000)).toBe('22023')
      expect(await call('api_key', 'not-a-hash', 1, 60_000)).toBe('22023')
      expect(await call('api_key', 'a'.repeat(64), 0, 60_000)).toBe('22023')
      expect(await call('api_key', 'a'.repeat(64), 1, 10)).toBe('22023')
      expect(await call('api_key', 'a'.repeat(64), 1, 60_000)).toBe('ok')
    })
  })
}

suite('shared rate limits (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('shared rate limits (Postgres server)', () => createServerTestDatabase(serverUrl))

describe('falling back to the process when the database fails', () => {
  it('answers from the local limiter and keeps its limit', async () => {
    const broken = { hit: async () => Promise.reject(new Error('down')) }
    const local = createSlidingWindowRateLimiter({ limit: 2, windowMs: 60_000, now: () => 0 })
    const limiter = withLocalFallback(broken, local, 'test')
    const original = console.error
    console.error = () => undefined
    try {
      expect([(await limiter.hit('k')).allowed, (await limiter.hit('k')).allowed, (await limiter.hit('k')).allowed]).toEqual([true, true, false])
    } finally {
      console.error = original
    }
  })
})
