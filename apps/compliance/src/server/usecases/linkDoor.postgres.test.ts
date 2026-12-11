/**
 * The party link's own limits on the Postgres counter (site pass, 11 December
 * 2026). In supabase mode context.ts counts `link_unknown`, `link_row` and
 * `link_organisation` in the database (`app.rate_limit_hit`,
 * packages/db/src/rate-limits.ts, question 78), shared by every server
 * instance; `linkDoor.test.ts` checks the same order on core's per-process
 * counters only. Here `openPartyLink` runs with the four limiters built as
 * context.ts builds them in supabase mode, two instances at once (as two
 * servers), on PGlite with every migration and, when
 * IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres server, on that
 * server, where the tries at once really are at once.
 *
 * The per-token limit is lowered to 5 so a flood is a few tries; the per
 * organisation and unknown-token limits keep their real numbers (600).
 * The link rows are found by a fake lookup, as in linkDoor.test.ts: what is
 * under test is the counter, not the store.
 */
import { hashLinkToken, type AnyRateLimiter, type LinkRecord } from '@identlayer/core'
import { createPostgresRateLimiter } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SystemPort } from '../system'
import { PARTY_LINK_PURPOSE } from './_links'
import { openPartyLink, type PublicCtx } from './openPartyLink'

const LINK_LIMIT = 5
const DAY = 86_400_000

type Row = LinkRecord & { id: string }

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let rows: Map<string, { orgId: string; link: Row }>
    const now = new Date()

    beforeEach(async () => {
      db = await open()
      rows = new Map()
    })
    afterEach(async () => {
      await db.close()
    })

    const system = (): SystemPort => ({ findLinkByTokenHash: async (hash: string) => rows.get(hash) ?? null }) as unknown as SystemPort

    function addLink(orgId: string, n: number, change: Partial<LinkRecord> = {}): string {
      const token = `demo-pg-token-${orgId}-${String(n)}`
      const id = `DEMO-LINK-${orgId}-${String(n)}`
      rows.set(hashLinkToken(token), {
        orgId,
        link: { id, partyId: `DEMO-PARTY-${String(n)}`, dealId: `DEMO-DEAL-${orgId}`, purpose: PARTY_LINK_PURPOSE, tokenHash: hashLinkToken(token), expiresAt: new Date(now.getTime() + 3 * DAY).toISOString(), usedAt: null, ...change },
      })
      return token
    }

    /** One server instance's limiters, as context.ts builds them in supabase mode (scopes and windows), with the per-token count lowered. */
    function instance(): PublicCtx {
      const counter = (scope: string, limit: number): AnyRateLimiter => createPostgresRateLimiter(() => db.client, { scope, limit, windowMs: 60_000 })
      return {
        system: system(),
        now,
        rateLimiter: counter('link_address', 20),
        globalRateLimiter: counter('link_unknown', 600),
        linkRateLimiter: counter('link_row', LINK_LIMIT),
        organisationRateLimiter: counter('link_organisation', 600),
      }
    }

    const kind = async (ctx: PublicCtx, token: string): Promise<string> => {
      const answer = await openPartyLink(ctx, { token, clientKey: null })
      return answer.ok ? 'open' : answer.reason
    }

    it("one token's flood, spread over two instances, stops at that token and leaves another link of the same organisation open", async () => {
      const [first, second] = [instance(), instance()]
      const flooded = addLink('org-demo-realty', 1)
      const other = addLink('org-demo-realty', 2)
      const answers: string[] = []
      for (let n = 0; n < 20; n += 1) answers.push(await kind(n % 2 === 0 ? first : second, flooded))
      expect(answers.filter((answer) => answer === 'open')).toHaveLength(LINK_LIMIT)
      expect(answers.slice(LINK_LIMIT)).toEqual(Array.from({ length: 20 - LINK_LIMIT }, () => 'rate_limited'))
      /* The other link opens on either instance, up to its own count. */
      for (let n = 0; n < LINK_LIMIT; n += 1) expect(await kind(n % 2 === 0 ? second : first, other)).toBe('open')
      expect(await kind(first, other)).toBe('rate_limited')
      /* The counts are kept per token in the shared table, hashed: the flooded link at its limit, the refused tries not counted. */
      const counted = await db.superuser(`select scope, key_hash, hits from app.rate_limit_windows where scope in ('link_row', 'link_organisation', 'link_unknown') order by scope, hits desc`)
      expect(counted.filter((row) => row['scope'] === 'link_row').map((row) => Number(row['hits']))).toEqual([LINK_LIMIT, LINK_LIMIT])
      expect(counted.filter((row) => row['scope'] === 'link_organisation').map((row) => Number(row['hits']))).toEqual([2 * LINK_LIMIT])
      expect(counted.filter((row) => row['scope'] === 'link_unknown')).toEqual([])
      expect(JSON.stringify(counted)).not.toMatch(/demo-pg-token|org-demo-realty/)
    })

    it('tries at once on one token let exactly its limit through, and another token is untouched', async () => {
      const [first, second] = [instance(), instance()]
      const flooded = addLink('org-demo-realty', 1)
      const other = addLink('org-demo-realty', 2)
      const answers = await Promise.all(Array.from({ length: 30 }, (_, n) => kind(n % 2 === 0 ? first : second, flooded)))
      expect(answers.filter((answer) => answer === 'open')).toHaveLength(LINK_LIMIT)
      expect(answers.filter((answer) => answer === 'rate_limited')).toHaveLength(30 - LINK_LIMIT)
      expect(await kind(second, other)).toBe('open')
    })

    it('a flood of made-up tokens counts against the unknown and per-token counts only, and a real link still opens', async () => {
      const ctx = instance()
      const buyer = addLink('org-demo-realty', 1)
      const answers = new Set<string>()
      for (let n = 0; n < 30; n += 1) answers.add(await kind(ctx, `demo-pg-guess-${String(n % 3)}`))
      expect(answers).toEqual(new Set(['unavailable', 'rate_limited']))
      expect(await kind(ctx, buyer)).toBe('open')
      const counted = await db.superuser(`select scope from app.rate_limit_windows where scope = 'link_organisation'`)
      expect(counted).toHaveLength(1)
    })

    it('review of the site pass: a made-up token is limited at the same try as a real one, so the count never tells them apart', async () => {
      const [first, second] = [instance(), instance()]
      const real = addLink('org-demo-realty', 1)
      const answer = async (token: string, n: number) => (await kind(n % 2 === 0 ? first : second, token)) === 'rate_limited' ? 'limited' : 'let through'
      const realAnswers: string[] = []
      const madeUpAnswers: string[] = []
      for (let n = 0; n < LINK_LIMIT + 3; n += 1) {
        realAnswers.push(await answer(real, n))
        madeUpAnswers.push(await answer('demo-pg-made-up-0000000000000000', n))
      }
      expect(madeUpAnswers).toEqual(realAnswers)
      expect(realAnswers.indexOf('limited')).toBe(LINK_LIMIT)
    })

    it('review of the site pass: an expired or used link of an organisation, flooded, never counts against that organisation', async () => {
      const ctx = instance()
      const expired = addLink('org-demo-realty', 1, { expiresAt: new Date(now.getTime() - DAY).toISOString() })
      const used = addLink('org-demo-realty', 2, { usedAt: new Date(now.getTime() - 1000).toISOString() })
      for (let n = 0; n < 20; n += 1) {
        await kind(ctx, expired)
        await kind(ctx, used)
      }
      expect(await db.superuser(`select scope from app.rate_limit_windows where scope = 'link_organisation'`)).toEqual([])
      expect(await kind(ctx, addLink('org-demo-realty', 3))).toBe('open')
    })

    it("review of the site pass: one organisation at its own limit, across two instances, does not close another organisation's link", async () => {
      const ORG_LIMIT = 7
      const narrow = (): PublicCtx => ({ ...instance(), organisationRateLimiter: createPostgresRateLimiter(() => db.client, { scope: 'link_organisation', limit: ORG_LIMIT, windowMs: 60_000 }) })
      const [first, second] = [narrow(), narrow()]
      const a = [addLink('org-demo-realty', 1), addLink('org-demo-realty', 2)]
      const b = addLink('org-demo-homes', 3)
      const answers = await Promise.all(Array.from({ length: 2 * LINK_LIMIT }, (_, n) => kind(n % 2 === 0 ? first : second, a[n % 2]!)))
      expect(answers.filter((value) => value === 'open')).toHaveLength(ORG_LIMIT)
      expect(await kind(first, addLink('org-demo-realty', 4))).toBe('rate_limited')
      expect(await kind(second, b)).toBe('open')
      expect(await kind(first, b)).toBe('open')
    })
  })
}

suite('party link limits on the Postgres counter (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('party link limits on the Postgres counter (Postgres server)', () => createServerTestDatabase(serverUrl))
