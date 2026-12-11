/**
 * What a party link page sends to the browser (payloads pass, 11 December
 * 2026), read as served: the HTML with its inline React Server Components
 * payload, the payload a client navigation fetches (the `RSC: 1` request),
 * and every script chunk the HTML names, which includes the root error
 * page's (src/app/global-error.tsx).
 *
 * For a dealer's company customer, a corporate services client and an
 * accounting client, none carries a real estate word, a staff-only key (the
 * shell's, the "not for you" page's, the status and outbox pages') or report
 * wording; and no chunk carries the status page's, the local outbox's or the
 * party link email's words, which reached every page through the root error
 * page's import of the whole of system.json.
 *
 * And the link's own error page, which now reads its words from the link
 * layout (src/app/l/[token]/layout.tsx), not the root's, drawn through a real
 * failed request.
 *
 * Runs on the server of sector-words (see the top of
 * e2e/sector-words.spec.ts), which writes the links it opens, with the
 * test-only IDENTLAYER_TEST_ERROR_PAGES=1 on `next start`
 * (src/server/test-failure.ts):
 *
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/sector-link-fixtures.ts && IDENTLAYER_TEST_ERROR_PAGES=1 node_modules/.bin/next start -p 3383'
 *   E2E_PORT=3383 E2E_DATA_NAME=payloads-e2e NEXT_DIST_DIR=.next-payloads E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=link-payload
 */
import { expect, test, type APIRequestContext } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { streamed } from './helpers'

interface Party {
  name: string
  token: string
}
const fixtures = (): { dealer: { company: Party }; csp: Party; auditors: Party } => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'sector-link-fixtures.json'), 'utf8'))

/** Real estate's words, as e2e/sector-words.spec.ts holds them. "Sale of a property" is a source of money and the one exception. */
const REAL_ESTATE_WORDS = /\b(brokers?|brokerages?|propert(y|ies)|real estate|developers?|buyers?|sellers?|off-plan|realty)\b/i
/** Keys and words only staff screens and server pages use: the shell, the "not for you" and paused pages, the case statuses, the status and outbox pages, the root description. */
const STAFF_ONLY = /notForYou|paletteTitle|skipToContent|signedInAs|demoNotice|with_compliance|on_hold|mfaSetUp|dataStoreLocal|eventChains|outbox|partyLinkSectors|Sign in as someone else|Local demo store|Compliance for UAE real estate brokers/
/** In the script chunks, where code names like a shell's `skipToContent` prop are not words: the sentences of the message files that once rode along with a whole JSON import, and the staff and real estate ones. */
const CHUNK_WORDS = /Local demo store|Supabase database with|Email outbox|Emails the app would have sent|Compliance for UAE real estate brokers|partyLinkSectors|your broker|property sale|This area is for|Sign in as someone else|Demo data\. Every name/
/** Report wording (e2e/helpers.ts REPORT_WORDS, without "report", which Next's own runtime names). */
const REPORT_WORDING = /\b(REAR|STR|SAR|PNMR|CNMR|goAML)\b|suspici|sanction/i

let address = 60
async function get(request: APIRequestContext, url: string, headers: Record<string, string> = {}): Promise<string> {
  address += 1
  const response = await request.get(url, { headers: { 'x-real-ip': `198.51.100.${String(address)}`, ...headers } })
  expect(response.status(), url).toBe(200)
  return response.text()
}

/*
 * Two exceptions. "Sale of a property" is a source of money every sector
 * offers. `"role":"buyer"` is the link view's `role` (LinkFlowView in
 * src/server/usecases/linkFlowView.ts): the deal side from the data model,
 * which a dealer's sale and an engagement also record as "buyer". It is a
 * value the flow compares, never shown; renaming it on the wire is left open
 * (payloads pass report).
 */
function clean(label: string, text: string) {
  const words = text.replaceAll('Sale of a property', '').replaceAll('\\"role\\":\\"buyer\\"', '').replaceAll('"role":"buyer"', '')
  expect(words, `${label}: ${REAL_ESTATE_WORDS.exec(words)?.[0]}`).not.toMatch(REAL_ESTATE_WORDS)
  expect(text, `${label}: ${STAFF_ONLY.exec(text)?.[0]}`).not.toMatch(STAFF_ONLY)
  expect(text, `${label}: ${REPORT_WORDING.exec(text)?.[0]}`).not.toMatch(REPORT_WORDING)
}

test.setTimeout(120_000)

test("a party link page of another sector sends no real estate word, no staff-only key and no report wording, in its payload or its scripts", async ({ request }) => {
  const f = fixtures()
  for (const [label, party] of [
    ['dealer company customer', f.dealer.company],
    ['corporate services client', f.csp],
    ['accounting client', f.auditors],
  ] as const) {
    const html = await get(request, `/l/${party.token}`)
    /* The page is the link's: its flow, its person, and its error page's words in the client messages. */
    expect(html).toContain('data-testid="link-flow"')
    expect(html).toContain(party.name)
    expect(html).toContain('linkError')
    expect(html).toContain('This page did not load')
    clean(`${label} HTML`, html)

    const flight = await get(request, `/l/${party.token}`, { RSC: '1' })
    expect(flight).toContain('linkError')
    clean(`${label} RSC payload`, flight)

    const chunks = [...new Set([...html.matchAll(/static\/chunks\/[\w.~-]+\.js/g)].map((match) => match[0]))]
    expect(chunks.length, label).toBeGreaterThan(3)
    let globalError = false
    for (const chunk of chunks) {
      const code = await get(request, `/_next/${chunk}`)
      if (code.includes('Something failed before the page could start')) globalError = true
      expect(code, `${label} ${chunk}: ${CHUNK_WORDS.exec(code)?.[0]}`).not.toMatch(CHUNK_WORDS)
    }
    /* The root error page's chunk is among those read, with its own words only. */
    expect(globalError, `${label}: the root error page's chunk is loaded`).toBe(true)
  }
})

test("the link's error page reads its own words from the link layout, and \"Try again\" opens the link once it works", async ({ page, context }) => {
  const party = fixtures().csp
  const armed = path.join(E2E_DATA_DIR, 'test-fail-link')
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.90' })
  fs.writeFileSync(armed, 'payloads pass')
  try {
    await page.goto(`/l/${party.token}`)
    await streamed(page)
    const error = page.getByTestId('link-error')
    await expect(error).toBeVisible()
    await expect(error.getByRole('heading', { level: 1 })).toHaveText('This page did not load')
    await expect(error).toContainText('The steps you finished before this are kept on this link.')
    await expect(page.getByTestId('error-page')).toHaveCount(0)
    /* No detail of what failed: the thrown message names a demo record. */
    expect(await page.content()).not.toContain('DEMO-FAIL-0001')
  } finally {
    fs.rmSync(armed, { force: true })
  }
  await page.getByTestId('link-error').getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByTestId('link-flow')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('link-error')).toHaveCount(0)
})
