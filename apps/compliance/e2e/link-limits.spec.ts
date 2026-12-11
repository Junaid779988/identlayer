/**
 * The party link's per-token limit in a browser (site pass, 11 December
 * 2026). The doors pass gave each party link its own count (`link_row`, 60
 * tries a minute per token, keyed by the token's hash) beside the count per
 * organisation (`link_organisation`, 600), and tested it in
 * `src/server/usecases/linkDoor.test.ts` only. Here, through the running
 * app with no client address (the default: no `x-real-ip` is sent, so the
 * per-address count never applies), one buyer's link is opened until it
 * answers "Too many tries", and then:
 *
 *  - another link of the same organisation still opens its welcome screen;
 *  - a made-up token still answers "This link is not available", not "Too
 *    many tries", so the limited link tells nothing about the other one;
 *  - the flooded link still answers "Too many tries" and nothing else: no
 *    name, no organisation, no step.
 *
 * The test-only IDENTLAYER_TEST_LINK_LIMIT=3 (`src/server/test-door-limit.ts`,
 * local mode only, refused at start in supabase mode) lowers the per-token
 * count to 3, so the limit is reached in a few page loads; the per
 * organisation count stays 600. The same two counts on the Postgres counter
 * (`app.rate_limit_hit`) are in `src/server/usecases/linkDoor.postgres.test.ts`.
 *
 * It runs on its own server, port and data directory, with the link fixtures:
 *
 *   NEXT_DIST_DIR=.next-site-share node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/link-e2e-fixtures.ts && IDENTLAYER_TEST_LINK_LIMIT=3 node_modules/.bin/next start -p 3384'
 *   E2E_PORT=3384 E2E_DATA_NAME=site-link-limits NEXT_DIST_DIR=.next-site-share E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=link-limits
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { E2E_DATA_DIR } from '../playwright.config'
import { streamed } from './helpers'

interface LinkFixtures {
  parties: Record<'buyer' | 'buyerRetry' | 'company' | 'seller', { name: string; token: string }>
}

/** The test limit the server is started with (IDENTLAYER_TEST_LINK_LIMIT). */
const LIMIT = 3

test.describe.configure({ mode: 'serial' })

const fixtures = (): LinkFixtures => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'link-fixtures.json'), 'utf8')) as LinkFixtures

/** Opens a link page and says what it answered: the open flow, "Too many tries" or "not available". */
async function visit(page: Page, token: string): Promise<'open' | 'limited' | 'unavailable'> {
  await page.goto(`/l/${token}`)
  await streamed(page)
  const open = page.getByTestId('link-open')
  const closed = page.getByTestId('link-unavailable')
  await expect(open.or(closed)).toBeVisible()
  if (await open.isVisible()) return 'open'
  const title = await closed.getByRole('heading', { level: 1 }).innerText()
  if (title === 'Too many tries') return 'limited'
  expect(title).toBe('This link is not available')
  return 'unavailable'
}

for (const [width, flooded, other] of [[390, 'buyer', 'seller'], [1440, 'buyerRetry', 'company']] as const) {
  test(`one link opened past its own limit does not close another link of the same organisation, at ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    const parties = fixtures().parties
    const target = parties[flooded]
    const bystander = parties[other]

    /* The flood: page loads of one link until it answers "Too many tries". A page load is at least one try, so it never takes more than the limit plus one. */
    const answers: string[] = []
    for (let n = 0; n <= LIMIT + 1 && answers.at(-1) !== 'limited'; n += 1) answers.push(await visit(page, target.token))
    expect(answers.at(-1), `answers to the flooded link: ${answers.join(', ')}`).toBe('limited')
    expect(answers[0]).toBe('open')
    expect(answers.filter((answer) => answer === 'open').length).toBeLessThanOrEqual(LIMIT)
    expect(answers).not.toContain('unavailable')

    /* The limited page says only to wait: no name, no organisation, no step. */
    const body = await page.locator('body').innerText()
    expect(body).toContain('Wait a minute, then open the link from your message again.')
    expect(body).not.toContain(target.name)
    expect(body).not.toMatch(/Demo Realty|Step \d/)

    /* Another link of the same organisation opens, and opens again. */
    expect(await visit(page, bystander.token)).toBe('open')
    await expect(page.getByTestId('link-flow')).toHaveAttribute('data-ready', 'true')
    expect(await visit(page, bystander.token)).toBe('open')

    /* A made-up token is not limited by the flood: it answers as any unknown token does. */
    expect(await visit(page, `DEMO-made-up-${String(width)}-0000000000000000000000000000`)).toBe('unavailable')

    /* And the flooded link is still limited. */
    expect(await visit(page, target.token)).toBe('limited')
  })
}
