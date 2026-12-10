/**
 * The brokerage workspace (M4 part two), through the running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3103 E2E_DATA_NAME=workspace-e2e NEXT_DIST_DIR=.next-workspace-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3103' \
 *   node_modules/.bin/playwright test --project=workspace
 *
 * Acceptance:
 *  - An agent creates a deal, adds a buyer, sends a link and records a payment.
 *  - The agent's pages, and every response the browser receives for them, hold
 *    no report, match or risk wording for Creek Vista, which has a report draft
 *    in the console. Sunset Demo Residences has none, and the agent's words
 *    for the two are the same.
 *  - A viewer can read and cannot write.
 */
import { expect as baseExpect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { signInAs, streamed } from './helpers'

interface Seed {
  deals: Record<'creekVista' | 'highRisk' | 'palmCourt' | 'estates', string>
  parties: Record<'creekVistaBuyer' | 'highRiskBuyer', string>
}

function seed(): Seed {
  return JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'seed.json'), 'utf8')) as Seed
}

/** Ids of every report in this run's store, read from the data file. The app never sends them to an agent. */
function reportIds(): string[] {
  const data = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'local.json'), 'utf8')) as Record<string, unknown>
  const found: string[] = []
  const walk = (value: unknown, key: string): void => {
    if (Array.isArray(value)) {
      if (key === 'reports' || key === 'reportFilings') for (const row of value) if (typeof (row as { id?: unknown }).id === 'string') found.push((row as { id: string }).id)
      value.forEach((item) => walk(item, key))
    } else if (value !== null && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) walk(child, name)
    }
  }
  walk(data, '')
  return found
}

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)
/* The dev server compiles as it goes, so the first look at a screen can be slow. */
const expect = baseExpect.configure({ timeout: 20_000 })

const heading = (page: Page) => page.locator('#main-content h1').filter({ visible: true })
/* The dev router can keep an earlier page hidden in the document, so every lookup asks for what is shown. */
const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true })

/** Report types and words, and the words of a check's findings, that must never reach an agent. */
const REPORT_TYPES = /\b(REAR|DPMSR|STR|SAR|HRCA?|CNMR|PNMR|AIFT?|RFIT?)\b/
/* "On hold" is left out: it is one of the shared status words sent with every page, the same for every deal. The vocabulary check below covers it. */
const FORBIDDEN = /go\s?aml|suspici|report|draft|\bfiling|deadline|\bmatch\b|\bmatched\b|partial match|possible match|\brisk\b|\brating\b|enhanced check|tipping/i

/** Everything the server sends for a route: the HTML and both router payloads. */
async function everythingSentTo(page: Page, route: string): Promise<string> {
  const html = await page.request.get(route, { maxRedirects: 0 })
  const rsc = await page.request.get(route, { maxRedirects: 0, headers: { RSC: '1', 'Next-Router-Prefetch': '1' } })
  const full = await page.request.get(route, { maxRedirects: 0, headers: { RSC: '1' } })
  return `${await html.text()}\n${await rsc.text()}\n${await full.text()}`
}

/** Opens a route in the browser and collects the text of every document and data response it received. */
async function visitAndCollect(page: Page, route: string): Promise<string> {
  const bodies: Promise<string>[] = []
  /*
   * Bodies are read once the request has finished. In a production build the router
   * reads only part of some prefetch responses and then lets them go, and waiting on
   * those bodies never ends. The router payloads are fetched in full below instead.
   */
  const read = async (request: import('@playwright/test').Request): Promise<string> => {
    const response = await request.response()
    if (response === null) return ''
    const type = response.request().resourceType()
    const contentType = response.headers()['content-type'] ?? ''
    /* The dev server's own error overlay asks for source frames of the app's code. That is tooling, not something the app sends to a person. */
    if (new URL(response.url()).pathname.startsWith('/__nextjs')) return ''
    if (type === 'document' || type === 'fetch' || contentType.includes('text/x-component') || contentType.includes('json')) return response.text().catch(() => '')
    return ''
  }
  const listener = (request: import('@playwright/test').Request) => void bodies.push(read(request))
  page.on('requestfinished', listener)
  await page.goto(route)
  await streamed(page)
  await expect(heading(page)).toBeVisible()
  await page.waitForLoadState('networkidle')
  page.off('requestfinished', listener)
  for (const headers of [{ RSC: '1' }, { RSC: '1', 'Next-Router-Prefetch': '1' }] as Record<string, string>[]) bodies.push(page.request.get(route, { headers, maxRedirects: 0 }).then((answer) => answer.text()))
  return (await Promise.all(bodies)).join('\n')
}

/** The words around the first hit, so a failure says what leaked rather than printing the whole page. */
function around(text: string, pattern: RegExp): string | null {
  const hit = pattern.exec(text)
  return hit === null ? null : text.slice(Math.max(0, hit.index - 80), hit.index + hit[0].length + 80)
}

function assertNothingLeaks(text: string, where: string) {
  expect(around(text, REPORT_TYPES), `${where} names a report type`).toBeNull()
  expect(around(text, FORBIDDEN), `${where} uses report, match or risk wording`).toBeNull()
  for (const id of reportIds()) expect(text.includes(`"${id}"`), `${where} holds report id ${id}`).toBe(false)
}

/** The words the deal page prints for statuses and the timeline: the vocabulary an agent learns. */
async function vocabulary(page: Page): Promise<string[]> {
  const pills = await page.locator('#main-content [data-status]').filter({ visible: true }).allInnerTexts()
  const waiting = await shown(page, 'waiting').allInnerTexts()
  const stages = await shown(page, 'stage').allInnerTexts()
  const spine = await page.locator('#main-content ol[aria-label="Timeline"] li p').filter({ visible: true }).allInnerTexts()
  const next = await shown(page, 'deal-next').innerText()
  return [...new Set([...pills, ...waiting, ...stages, ...spine, next].map((text) => text.trim()).filter((text) => text !== '' && !/^\d/.test(text)))].sort()
}

/** Nothing wider than the screen. */
async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${page.url()} scrolls sideways`).toBeLessThanOrEqual(0)
}

test.describe('an agent works a deal', () => {
  test('creates a deal with a buyer, sends a link, and records a payment', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await signInAs(page, 'agent')
    await expect(shown(page, 'summary-you')).toBeVisible()
    await page.getByRole('link', { name: 'New deal' }).first().click()
    await expect(heading(page)).toHaveText('New deal')

    /* A wizard: property, payment, parties, then a check. Forgiving: an empty step says what is missing, next to each field. */
    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Property')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Choose the emirate the property is in.')).toBeVisible()
    await expect(page.getByText('Enter the community or building name.')).toBeVisible()

    await page.getByRole('combobox', { name: 'Emirate' }).click()
    await page.getByRole('option', { name: 'Dubai' }).click()
    await page.getByLabel('Community or building').fill('Demo Lakes')
    await page.getByLabel('Unit', { exact: true }).fill('4402')
    await page.getByLabel('Permit or title deed number').fill('DEMO-TITLE-4402')
    await page.getByRole('radio', { name: 'Freehold' }).check()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Payment')
    await expect(page.getByTestId('new-deal-step-title')).toBeFocused()
    await page.getByLabel('Price in AED').fill('2,400,000')
    await page.getByRole('checkbox', { name: 'Mortgage' }).check()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Parties')
    await page.getByLabel('Full name or company name').fill('Demo Buyer Ito')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Check and create')
    await expect(page.getByTestId('review-payment')).toContainText('Mortgage')
    await page.getByRole('button', { name: 'Create deal' }).click()

    await page.waitForURL(/\/app\/deals\/[^/]+$/)
    await expect(heading(page)).toHaveText('Demo Lakes, unit 4402')
    await expect(page.locator('#main-content')).toContainText('AED 2,400,000')
    const party = shown(page, 'deal-party').filter({ hasText: 'Demo Buyer Ito' })
    await expect(party.getByTestId('stage')).toHaveText('Link not sent')
    await expect(shown(page, 'deal-next')).toContainText('Send a link')

    /* Send the link by email. The link shows once, to copy into a message. */
    const send = party.getByTestId('send-link')
    await send.getByRole('button', { name: 'Send link' }).click()
    await expect(send.getByText('Enter an email address, or create the link to copy instead.')).toBeVisible()
    await send.getByLabel('Their email address').fill('demo.buyer.ito@example.test')
    await send.getByRole('button', { name: 'Send link' }).click()
    await expect(page.getByText('Link sent', { exact: true }).first()).toBeVisible()
    const ready = shown(page, 'link-ready')
    await expect(ready.getByRole('textbox')).toHaveValue(/\/l\/[A-Za-z0-9_-]+$/)
    await ready.getByRole('button', { name: 'Copy link' }).click()
    await expect(page.getByText('Link copied').first()).toBeVisible()
    await expect(party.getByTestId('stage')).toHaveText('Completing steps')
    /* The page refreshed to the new stage, and the link shown once is still there to copy. */
    await expect(shown(page, 'link-ready').getByRole('textbox')).toHaveValue(/\/l\/[A-Za-z0-9_-]+$/)
    await expect(shown(page, 'deal-next')).toContainText('The parties are completing their steps')

    /* Record a payment: AED 60,000 in cash. */
    await page.locator('summary').filter({ hasText: 'Record a payment', visible: true }).click()
    const form = shown(page, 'record-payment')
    await form.getByRole('radio', { name: 'Cash' }).check()
    await form.getByLabel('Amount in AED').fill('60,000')
    await page.getByRole('button', { name: 'Record payment' }).click()
    await expect(page.getByText('Payment recorded').first()).toBeVisible()
    await expect(shown(page, 'payments')).toContainText('Cash')
    await expect(shown(page, 'payments')).toContainText('AED 60,000')
    await expect(page.locator('ol[aria-label="Timeline"]')).toContainText('Payment recorded')

    /* The cash payment calls for a report in the console. Nothing of it reaches the agent's page or its payloads. */
    assertNothingLeaks(await everythingSentTo(page, new URL(page.url()).pathname), 'new deal after a cash payment')

    /* The deal is on the list, under "Waiting on parties", and found by search. */
    await page.goto('/app/deals?filter=party')
    await streamed(page)
    await expect(shown(page, 'deal-list')).toContainText('Demo Lakes, unit 4402')
    await page.goto('/app/deals?q=ito')
    await streamed(page)
    await expect(shown(page, 'deal-list').locator('> li')).toHaveCount(1)
    await page.goto('/app/deals?q=nothing-like-this')
    await streamed(page)
    await expect(shown(page, 'deals-none')).toBeVisible()
  })

  test('adds a seller from the deal page and creates a link to copy', async ({ page }) => {
    await signInAs(page, 'agent')
    await page.goto('/app/deals?q=Demo%20Lakes')
    await streamed(page)
    await shown(page, 'deal-list').getByRole('link').first().click()
    await expect(heading(page)).toHaveText('Demo Lakes, unit 4402')
    await page.locator('summary').filter({ hasText: 'Add a party', visible: true }).click()
    const add = shown(page, 'add-party')
    await add.getByRole('radio', { name: 'Seller' }).check()
    await add.getByLabel('Full name or company name').fill('Demo Seller Park')
    await page.getByRole('button', { name: 'Add party' }).click()
    await expect(page.getByText('Party added').first()).toBeVisible()
    const seller = shown(page, 'deal-party').filter({ hasText: 'Demo Seller Park' })
    await expect(seller.getByTestId('stage')).toHaveText('Link not sent')
    await seller.getByRole('button', { name: 'Create link to copy' }).click()
    await expect(seller.getByTestId('link-ready').getByRole('textbox')).toHaveValue(/\/l\//)
  })
})

test.describe('no tipping off in the workspace', () => {
  test('a deal with a report draft and one without send the agent the same words, and no report, match or risk wording', async ({ page }) => {
    const { deals, parties } = seed()
    expect(reportIds().length).toBeGreaterThan(0)
    await signInAs(page, 'agent')

    const words: Record<string, string[]> = {}
    for (const [name, dealId] of [['creekVista', deals.creekVista], ['highRisk', deals.highRisk]] as const) {
      const route = `/app/deals/${dealId}`
      const received = await visitAndCollect(page, route)
      assertNothingLeaks(received, `${name} browser responses`)
      assertNothingLeaks(await everythingSentTo(page, route), `${name} server responses`)
      await expect(shown(page, 'deal-party').getByTestId('stage')).toHaveText('Handed in')
      words[name] = (await vocabulary(page)).filter((word) => word !== 'Payment recorded')
    }
    expect(words['creekVista']).toEqual(words['highRisk'])

    for (const partyId of [parties.creekVistaBuyer, parties.highRiskBuyer]) {
      const route = `/app/parties/${partyId}`
      assertNothingLeaks(await visitAndCollect(page, route), `party ${partyId}`)
      assertNothingLeaks(await everythingSentTo(page, route), `party ${partyId}`)
    }
    for (const route of ['/app', '/app/deals', '/app/parties', '/app/team', '/app/settings']) {
      assertNothingLeaks(await everythingSentTo(page, route), route)
    }
  })

  test('another agent, or another brokerage, gets the same 404 as for a deal that does not exist, with nothing of it', async ({ page }) => {
    const { deals } = seed()
    await signInAs(page, 'agent-2')
    for (const dealId of [deals.creekVista, deals.estates, 'DEMO-nope']) {
      const response = await page.goto(`/app/deals/${dealId}`)
      await streamed(page)
      expect(response?.status(), dealId).toBe(404)
      await expect(shown(page, 'not-found')).toBeVisible()
      const sent = await everythingSentTo(page, `/app/deals/${dealId}`)
      expect(sent).not.toMatch(/Creek Vista|Demo Buyer Rahman|Demo Bay/)
    }
  })
})

test.describe('a viewer', () => {
  test('reads every deal and has no way to write', async ({ page }) => {
    const { deals } = seed()
    await signInAs(page, 'viewer')
    await expect(shown(page, 'read-only')).toBeVisible()
    await expect(page.getByRole('link', { name: 'New deal' })).toHaveCount(0)
    await page.goto(`/app/deals/${deals.palmCourt}`)
    await streamed(page)
    await expect(heading(page)).toHaveText('Palm Court, unit 310')
    await expect(shown(page, 'read-only')).toBeVisible()
    for (const id of ['add-party', 'record-payment', 'send-link']) await expect(page.getByTestId(id)).toHaveCount(0)
    await page.goto('/app/deals/new')
    await streamed(page)
    await expect(page.getByTestId('new-deal-form')).toHaveCount(0)
    await expect(shown(page, 'read-only')).toBeVisible()
    await page.goto('/app/team')
    await streamed(page)
    await expect(page.getByTestId('invite')).toHaveCount(0)
    await page.goto('/app/settings')
    await streamed(page)
    await expect(page.getByRole('button', { name: 'Save colour' })).toHaveCount(0)
  })
})

test.describe('a viewer calling the server directly', () => {
  /**
   * A server action is a public endpoint. The agent's own "Record payment" and
   * "Create link to copy" requests are caught before they reach the server,
   * then sent again, unchanged, with the viewer's session. The server must
   * refuse both and change nothing.
   */
  test('is refused when replaying the agent own payment and link requests', async ({ page }) => {
    const { deals } = seed()
    const caught: Array<{ url: string; headers: Record<string, string>; body: string }> = []
    await page.route('**/app/deals/**', async (route) => {
      const request = route.request()
      if (request.method() === 'POST' && request.headers()['next-action'] !== undefined) {
        caught.push({ url: request.url(), headers: request.headers(), body: request.postData() ?? '' })
        await route.abort()
        return
      }
      await route.continue()
    })

    /* Palm Court is agent-2's deal, and its buyer is still completing steps, so both forms are on the page. */
    await signInAs(page, 'agent-2')
    await page.goto(`/app/deals/${deals.palmCourt}`)
    await streamed(page)
    await expect(heading(page)).toBeVisible()
    const paymentsBefore = await page.getByTestId('payments').locator('> li').count()
    await page.locator('summary').filter({ hasText: 'Record a payment', visible: true }).click()
    const form = shown(page, 'record-payment')
    await form.getByRole('radio', { name: 'Cash' }).check()
    await form.getByLabel('Amount in AED').fill('55,000')
    await page.getByRole('button', { name: 'Record payment' }).click()
    await expect.poll(() => caught.length).toBe(1)
    const party = shown(page, 'deal-party').first()
    await party.getByText('Send a new link').click()
    await party.getByRole('button', { name: 'Create link to copy' }).click()
    await expect.poll(() => caught.length).toBe(2)
    await page.unroute('**/app/deals/**')

    /* Control: the same payment request, replayed by agent-2 themselves, is accepted. So the replay is a real request. */
    const [payment] = caught
    const { cookie: _agentCookie, ...agentHeaders } = payment?.headers ?? {}
    const accepted = await page.request.post(payment?.url ?? '', { headers: agentHeaders, data: payment?.body ?? '', maxRedirects: 0 })
    expect(await accepted.text()).toContain('"recorded":true')

    await signInAs(page, 'viewer')
    for (const request of caught) {
      const { cookie: _cookie, ...headers } = request.headers
      const response = await page.request.post(request.url, { headers, data: request.body, maxRedirects: 0 })
      const text = await response.text()
      expect(text, 'the server refuses the viewer').toContain('not_permitted')
      expect(text, 'no link reaches the viewer').not.toMatch(/\/l\/[A-Za-z0-9_-]{16,}/)
      expect(text).not.toContain('"recorded":true')
    }
    await page.goto(`/app/deals/${deals.palmCourt}`)
    await streamed(page)
    await expect(heading(page)).toBeVisible()
    await expect(page.getByTestId('payments').locator('> li')).toHaveCount(paymentsBefore + 1)
  })
})

test.describe('team and settings', () => {
  test('show the named officer to an agent, and let the owner invite and set the link colour', async ({ page }) => {
    await signInAs(page, 'agent')
    await page.goto('/app/team')
    await streamed(page)
    await expect(heading(page)).toHaveText('Team')
    await expect(shown(page, 'named-officers')).toContainText('Sara Demo')
    await expect(page.getByTestId('invite')).toHaveCount(0)

    await signInAs(page, 'owner')
    await page.goto('/app/team')
    await streamed(page)
    const invite = shown(page, 'invite')
    await invite.getByLabel('Email address').fill('demo.new.agent@example.test')
    await page.getByRole('button', { name: 'Send invitation' }).click()
    await expect(page.getByText('Invitation sent').first()).toBeVisible()
    await expect(shown(page, 'invitations')).toContainText('Agent')

    await page.goto('/app/settings')
    await streamed(page)
    await expect(shown(page, 'packs')).toContainText('UAE real estate')
    const accent = page.getByLabel('Accent colour')
    await accent.fill('FFE066')
    await expect(shown(page, 'accent-note')).toContainText('too hard to read')
    await accent.fill('0A6B5E')
    await expect(shown(page, 'accent-note')).toContainText('easy to read')
    await page.getByRole('button', { name: 'Save colour' }).click()
    await expect(page.getByText('Colour saved').first()).toBeVisible()
    await page.reload()
    await streamed(page)
    await expect(page.getByLabel('Accent colour')).toHaveValue('#0A6B5E')
  })
})

test.describe('layout and keyboard', () => {
  for (const width of [390, 1440]) {
    test(`every workspace page fits at ${width}px`, async ({ page }) => {
      const { deals, parties } = seed()
      await page.setViewportSize({ width, height: 900 })
      await signInAs(page, 'agent')
      for (const route of ['/app', '/app/deals', '/app/deals/new', `/app/deals/${deals.creekVista}`, '/app/parties', `/app/parties/${parties.creekVistaBuyer}`, '/app/team', '/app/settings']) {
        await page.goto(route)
        await streamed(page)
        await expect(heading(page)).toBeVisible()
        await noSidewaysScroll(page)
      }
    })
  }

  test('the deal filters are reachable by keyboard, with a visible focus ring', async ({ page }) => {
    await signInAs(page, 'agent')
    await page.goto('/app/deals')
    await streamed(page)
    await expect(heading(page)).toBeVisible()
    const target = shown(page, 'deal-filters').getByRole('link').nth(1)
    /* Tab from the top of the page until the second filter has focus: no mouse, no programmatic focus. */
    let reached = false
    for (let step = 0; step < 60 && !reached; step += 1) {
      await page.keyboard.press('Tab')
      reached = await target.evaluate((node) => node === document.activeElement)
    }
    expect(reached, 'the filter is in the tab order').toBe(true)
    const ring = await target.evaluate((node) => {
      const style = getComputedStyle(node)
      return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth), focusVisible: node.matches(':focus-visible') }
    })
    expect(ring.focusVisible).toBe(true)
    expect(ring.style).not.toBe('none')
    expect(ring.width).toBeGreaterThanOrEqual(2)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/filter=you/)
  })
})

/**
 * Screenshots of every workspace route at 1440 and 390, for design review.
 * Off by default. WORKSPACE_SCREENS=<directory> turns it on; WORKSPACE_SCREENS_SCALE sets the device scale (default 2).
 */
test.describe('screenshots', () => {
  const directory = process.env['WORKSPACE_SCREENS']
  test.skip(directory === undefined || directory === '', 'Set WORKSPACE_SCREENS to a directory to take them')

  test('every workspace route at 1440 and 390', async ({ browser }) => {
    test.setTimeout(600_000)
    const { deals, parties } = seed()
    const scale = Number(process.env['WORKSPACE_SCREENS_SCALE'] ?? 2)
    const routes: Array<{ name: string; path: string; persona: 'agent' | 'owner' | 'viewer' | 'agent-2' }> = [
      { name: 'home', path: '/app', persona: 'agent' },
      { name: 'deals', path: '/app/deals', persona: 'agent' },
      { name: 'deals-empty-search', path: '/app/deals?q=nothing-like-this', persona: 'agent' },
      { name: 'deals-new', path: '/app/deals/new', persona: 'agent' },
      { name: 'deal', path: `/app/deals/${deals.creekVista}`, persona: 'agent' },
      { name: 'deal-viewer', path: `/app/deals/${deals.palmCourt}`, persona: 'viewer' },
      { name: 'parties', path: '/app/parties', persona: 'agent' },
      { name: 'party', path: `/app/parties/${parties.creekVistaBuyer}`, persona: 'agent' },
      { name: 'team', path: '/app/team', persona: 'owner' },
      { name: 'settings', path: '/app/settings', persona: 'owner' },
    ]
    fs.mkdirSync(directory ?? '', { recursive: true })
    for (const width of [1440, 390]) {
      for (const persona of ['agent', 'agent-2', 'owner', 'viewer'] as const) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: scale, locale: 'en-AE', timezoneId: 'Asia/Dubai', reducedMotion: 'reduce' })
        const page = await context.newPage()
        await signInAs(page, persona)
        for (const route of routes.filter((item) => item.persona === persona)) {
          await page.goto(route.path)
          await streamed(page)
          await expect(heading(page)).toBeVisible()
          await page.waitForLoadState('networkidle')
          /* The dev server's own badge is not part of the product. */
          await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
          await page.screenshot({ path: path.join(directory ?? '', `${route.name}-${width}.png`), fullPage: true })
        }
        await context.close()
      }
    }
  })
})
