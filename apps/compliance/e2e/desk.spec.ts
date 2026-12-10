/**
 * The managed service desk (M9), through the running app.
 *
 * It runs on its own server, port and data directory, with the desk demo
 * seed (the managed officer is named for Demo Estates and only assists at
 * Demo Realty):
 *
 *   NEXT_DIST_DIR=.next-desk node_modules/.bin/next build
 *   E2E_PORT=3113 E2E_DATA_NAME=desk-e2e NEXT_DIST_DIR=.next-desk \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3113' \
 *   node_modules/.bin/playwright test --project=desk
 *
 * Acceptance (M9):
 *  - A managed officer who is the named officer for one demo client and not
 *    for another sees and opens items only for the first.
 *  - Decisions recorded through the desk carry the managed officer's name.
 *  - A desk staff member who is not an officer for a client cannot open its
 *    console, even with the session cookie written by hand.
 *  - The client console has the console's party, monitoring, audit,
 *    inspection and programme pages, the same screens as /console, with
 *    every link kept inside the desk.
 *  - The client console has the decisions, matches and reports lists. The
 *    named managed officer raises a report from the reports list; it is
 *    drafted in the client's record and logged on the desk's. An officer who
 *    only assists gets no list and no form.
 *  - The named managed officer exports and downloads the client's inspection
 *    pack through the desk (M7), with the integrity check and the access log.
 *    A pack never crosses organisations, and an officer who only assists gets
 *    none.
 *  - The named managed officer opens a document the client's buyer uploaded
 *    (the desk demo seed gives the Demo Estates buyer one): a download named
 *    by its hash, each read written to the client's record and the desk's
 *    first. Nobody else gets it, by either route.
 *  - Every page holds at 390 and 1440 px.
 */
import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { verifyInspectionZip } from '../../../packages/core/src/platform/inspection'
import { holdsDesktopLayout, signInAs, streamed } from './helpers'

const ESTATES = 'org-demo-estates'
const REALTY = 'org-demo-realty'
const DESK = 'org-demo-compliance-desk'
const OFFICER = 'Fatima Demo'
/* Demo Realty's deals and parties. None of it may reach the managed officer, who only assists there. */
const REALTY_DATA = /Marina Gate|Creek Vista|Palm Court|Harbour Row|Demo Holdings|Demo Buyer (Haddad|Volkov|Lin|Okafor)|Demo Gardens/

function seed(): { deals: Record<string, string>; parties: Record<string, string> } {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'desk-e2e', 'seed.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ReturnType<typeof seed>
}

/** A Demo Realty party whose source of funds names an uploaded document, read from this run's store. */
function realtyDocument(): { partyId: string; sha256: string } {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'desk-e2e', 'local.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { collections: { sourceOfFunds?: { orgId: string; partyId: string; documentPaths: string[] }[] } }
  for (const row of data.collections.sourceOfFunds ?? []) {
    const match = row.orgId === REALTY ? /\/([0-9a-f]{64})\.pdf$/.exec(row.documentPaths[0] ?? '') : null
    if (match?.[1] !== undefined) return { partyId: row.partyId, sha256: match[1] }
  }
  throw new Error('The seed has no uploaded document at Demo Realty')
}

/** The Demo Estates buyer's uploaded statement (the desk demo seed), read from this run's store. */
function estatesDocument(): { partyId: string; sha256: string } {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'desk-e2e', 'local.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { collections: { sourceOfFunds?: { orgId: string; partyId: string; documentPaths: string[] }[] } }
  for (const row of data.collections.sourceOfFunds ?? []) {
    const match = row.orgId === ESTATES ? /\/([0-9a-f]{64})\.pdf$/.exec(row.documentPaths[0] ?? '') : null
    if (match?.[1] !== undefined) return { partyId: row.partyId, sha256: match[1] }
  }
  throw new Error('The desk demo seed has no uploaded document at Demo Estates')
}

/** How many events of one kind one organisation's record holds in this run's store. */
function eventCount(orgId: string, kind: string): number {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'desk-e2e', 'local.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { collections: { events?: { orgId: string; kind: string }[] } }
  return (data.collections.events ?? []).filter((event) => event.orgId === orgId && event.kind === kind).length
}

/** Signs the person out and keeps every other cookie, so a desk cookie left behind is still sent. */
async function signOut(page: Page) {
  await page.context().clearCookies({ name: 'il_persona' })
}

/** The client console's list pages added with the shared console screens, and the decisions, matches and reports lists. */
const CLIENT_PAGES = ['/desk/console/decisions', '/desk/console/matches', '/desk/console/reports', '/desk/console/parties', '/desk/console/monitoring', '/desk/console/risk', '/desk/console/policies', '/desk/console/training', '/desk/console/inspection', '/desk/console/audit']

/** Packs exported in this run, shared between the tests below (the run is serial, one worker). */
const packs: { estates: string | null; realty: string | null } = { estates: null, realty: null }

/** "Open console" on Demo Estates from the clients page. */
async function openEstates(page: Page) {
  await page.goto('/desk', { waitUntil: 'networkidle' })
  await streamed(page)
  await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
  await page.waitForURL('**/desk/console')
}

/** Exports a pack for 1 November to 9 December from the inspection page in view, and returns its id. */
async function exportPack(page: Page, base: '/console' | '/desk/console'): Promise<string> {
  await page.goto(`${base}/inspection`, { waitUntil: 'networkidle' })
  await streamed(page)
  const form = page.getByTestId('inspection-export').filter({ visible: true })
  await form.getByLabel('From', { exact: true }).fill('2026-11-01')
  await form.getByLabel('To', { exact: true }).fill('2026-12-09')
  await form.getByRole('button', { name: 'Export inspection pack' }).click()
  await page.waitForURL((url) => url.pathname.startsWith(`${base}/inspection/`) && !url.pathname.slice(`${base}/inspection/`.length).includes('/'))
  return decodeURIComponent(new URL(page.url()).pathname.split('/').at(-1) ?? '')
}

async function fitsDesktop(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.locator('#main-content h1').first()).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${url} overflows by ${overflow}px`).toBeLessThanOrEqual(0)
  await holdsDesktopLayout(page, url)
}

async function fitsPhone(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.locator('#main-content h1').first()).toBeVisible()
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width, `${url} is ${width}px wide`).toBeLessThanOrEqual(390)
}

test('the managed officer sees and opens items only at the client they are named for', async ({ page }) => {
  await signInAs(page, 'managed-officer')

  /* Clients: both are listed, only the named one has a way into its console. */
  const estates = page.locator('[data-testid="clients"] li[data-client="Demo Estates"]')
  const realty = page.locator('[data-testid="clients"] li[data-client="Demo Realty"]')
  await expect(estates).toContainText('Named officer')
  await expect(realty).toContainText('Assisting')
  await expect(estates.getByTestId('open-console')).toHaveCount(1)
  await expect(realty.getByTestId('open-console')).toHaveCount(0)
  await expect(realty).toContainText('Opens to the named officer')
  await expect(estates.getByTestId('service-target')).toHaveText(/Not set/)

  /* The cross-client queue: items from Demo Estates only, ordered by deadline, Demo Realty counted and never listed. */
  await page.goto('/desk/queue', { waitUntil: 'networkidle' })
  await streamed(page)
  const rows = page.locator('[data-testid="desk-queue"] > li')
  await expect(rows.first()).toBeVisible()
  const clients = await rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-client')))
  expect(clients.length).toBeGreaterThan(0)
  expect(new Set(clients)).toEqual(new Set(['Demo Estates']))
  const rank = { without_delay: 0, due: 1, not_confirmed: 2, none: 3 } as Record<string, number>
  const kinds = await rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-deadline-kind') ?? ''))
  const ranks = kinds.map((kind) => rank[kind] ?? 9)
  expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
  await expect(page.getByTestId('assisted-count')).toContainText('one more client')
  const html = await (await page.request.get('/desk/queue')).text()
  expect(html).not.toMatch(REALTY_DATA)

  /* Opening an item takes the officer into Demo Estates' console, named in the banner, with the way back. */
  await rows.first().getByTestId('open-item').getByRole('button').click()
  await page.waitForURL(/\/desk\/console(\/|$)/)
  const banner = page.getByTestId('client-banner')
  await expect(banner).toContainText('You are working in Demo Estates')
  await expect(banner).toContainText(OFFICER)
  expect(page.url()).not.toContain(ESTATES)

  await banner.getByRole('button', { name: 'Back to the desk' }).click()
  await page.waitForURL('**/desk/queue')
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('console-none')).toBeVisible()
  await expect(page.getByTestId('client-banner')).toHaveCount(0)
})

test('a decision recorded through the desk carries the managed officer name', async ({ page }) => {
  await signInAs(page, 'managed-officer')
  await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
  await page.waitForURL('**/desk/console')
  await expect(page.getByTestId('desk-console')).toBeVisible()
  await expect(page.getByTestId('console-target')).toContainText('Not set')

  /* From the queue item (the cash payment report) to its deal, and a decision on it. */
  await page.locator('[data-testid="console-queue"] [data-kind="report"]').first().getByRole('link').click()
  await page.waitForURL('**/desk/console/reports/**')
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  await page.getByRole('link', { name: 'Open the deal' }).click()
  await page.waitForURL('**/desk/console/decisions/**')
  const form = page.getByTestId('decision-form')
  await form.getByLabel('Put on hold').check()
  await form.getByLabel('Reason').fill('Demo reason: waiting for the buyer to finish their checks.')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByText('Decision recorded').first()).toBeVisible()
  await expect(page.getByTestId('decision-history')).toContainText(OFFICER)
  await expect(page.getByTestId('decision-history')).toContainText('Put on hold')

  /* The desk's own record names the officer and the client. */
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await streamed(page)
  const activity = page.getByTestId('desk-activity')
  await expect(activity).toContainText('Recorded a decision')
  await expect(activity).toContainText(OFFICER)
  await page.goto(`/desk/clients/${ESTATES}`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('desk-activity')).toContainText('Recorded a decision')
  await expect(page.getByTestId('desk-activity')).toContainText(OFFICER)
})

test('a desk officer who is not the named officer for a client cannot open its console', async ({ page, context }) => {
  await signInAs(page, 'managed-officer')
  await page.goto(`/desk/clients/${REALTY}`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('console-entry-closed')).toBeVisible()
  await expect(page.getByTestId('open-console')).toHaveCount(0)
  await expect(page.getByTestId('desk-client-queue-closed')).toBeVisible()

  /* The session cookie written by hand names Demo Realty. It opens nothing. */
  const deal = seed().deals['highRisk'] ?? ''
  expect(deal).not.toBe('')
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-managed-officer|${REALTY}`, domain: 'localhost', path: '/desk' }])
  for (const url of ['/desk/console', '/desk/console/reused', `/desk/console/decisions/${deal}`, ...CLIENT_PAGES]) {
    await page.goto(url, { waitUntil: 'networkidle' })
    await streamed(page)
    await expect(page.getByTestId('console-closed')).toBeVisible()
    await expect(page.getByTestId('client-banner')).toHaveCount(0)
    expect(await (await page.request.get(url)).text(), url).not.toMatch(REALTY_DATA)
  }

  /* A cookie made for someone else is ignored. */
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-someone-else|${ESTATES}`, domain: 'localhost', path: '/desk' }])
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('console-none')).toBeVisible()

  /* People outside the desk get nothing from the client console, whatever the cookie says. */
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-managed-officer|${ESTATES}`, domain: 'localhost', path: '/desk' }])
  for (const persona of ['officer', 'deputy', 'owner', 'agent', 'viewer', 'developer-owner', 'platform-admin'] as const) {
    await signOut(page)
    await signInAs(page, persona)
    for (const url of ['/desk', '/desk/console', '/desk/console/reused', '/desk/console/reports', '/desk/console/decisions', '/desk/console/matches', `/desk/console/decisions/${seed().deals['estates'] ?? ''}`, '/desk/queue', `/desk/clients/${ESTATES}`]) {
      const body = await (await page.request.get(url)).text()
      expect(body, `${persona} ${url}`).not.toMatch(/data-testid="client-banner"|Demo Bay|Demo Buyer Estates|Report to prepare|Recorded through the desk|raise-report-form|Demo desk grounds/)
    }
  }
})

test('the desk fits a 390px phone and the queue is reachable by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signInAs(page, 'managed-officer')
  await fitsPhone(page, '/desk')
  await fitsPhone(page, '/desk/queue')
  await fitsPhone(page, `/desk/clients/${ESTATES}`)

  /* Keyboard only: Tab to the first "Open" and press Enter. Focus is visible on the way. */
  await page.goto('/desk/queue', { waitUntil: 'networkidle' })
  await streamed(page)
  const target = page.locator('[data-testid="desk-queue"] [data-testid="open-item"] button').first()
  let reached = false
  for (let step = 0; step < 60 && !reached; step += 1) {
    await page.keyboard.press('Tab')
    reached = await target.evaluate((element) => element === document.activeElement)
  }
  expect(reached).toBe(true)
  const outline = await target.evaluate((element) => getComputedStyle(element).outlineStyle)
  expect(outline).not.toBe('none')
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/desk\/console(\/|$)/)
  await expect(page.getByTestId('client-banner')).toBeVisible()
  await fitsPhone(page, page.url().replace(/^https?:\/\/[^/]+/, ''))
  await fitsPhone(page, '/desk/console')
})

test('the client console has the console screens for the client in hand, with every link kept inside the desk', async ({ page }) => {
  await signInAs(page, 'managed-officer')
  await openEstates(page)
  /* The rail leads to each of them. */
  for (const url of CLIENT_PAGES) await expect(page.locator(`nav a[href="${url}"]`).first(), url).toBeAttached()

  for (const url of CLIENT_PAGES) {
    await page.goto(url, { waitUntil: 'networkidle' })
    await streamed(page)
    await expect(page.getByTestId('client-banner'), url).toContainText('Demo Estates')
    await expect(page.locator('#main-content h1').first(), url).toBeVisible()
    const hrefs = await page.locator('#main-content a[href^="/"]').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
    expect(hrefs.filter((href) => /^\/(console|app)(\/|$)/.test(href)), url).toEqual([])
    expect(await (await page.request.get(url)).text(), url).not.toMatch(REALTY_DATA)
  }

  /* A party of the client, from the party list, on the same screen as the console's. */
  await page.goto('/desk/console/parties', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('parties')).toContainText('Demo Buyer Estates')
  await page.locator('[data-testid="parties"] li').first().getByRole('link').click()
  await page.waitForURL(/\/desk\/console\/parties\/[^/]+$/)
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  const partyLinks = await page.locator('#main-content a[href^="/"]').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
  expect(partyLinks.filter((href) => /^\/(console|app)(\/|$)/.test(href))).toEqual([])

  /* A policy topic, and a record that is not there answers 404. */
  await page.goto('/desk/console/policies', { waitUntil: 'networkidle' })
  await streamed(page)
  await page.locator('#main-content a[href^="/desk/console/policies/"]').first().click()
  await page.waitForURL(/\/desk\/console\/policies\/[a-z_]+$/)
  await expect(page.getByTestId('client-banner')).toBeVisible()
  for (const url of ['/desk/console/parties/nope', '/desk/console/inspection/nope', '/desk/console/policies/nope', '/desk/console/training/nope', '/desk/console/risk/versions/9']) {
    expect((await page.request.get(url)).status(), url).toBe(404)
  }
})

test('the named managed officer raises a report from the client reports list, and an officer who only assists cannot', async ({ page, context }) => {
  await signInAs(page, 'managed-officer')
  await openEstates(page)

  /* The decisions and matches lists, with every record link kept in the desk. */
  await page.goto('/desk/console/decisions', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  await expect(page.getByRole('heading', { level: 1, name: 'Decisions' })).toBeVisible()
  await page.goto('/desk/console/matches', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  await expect(page.getByRole('heading', { level: 1, name: 'Match review' })).toBeVisible()

  /* The reports list: drafts of Demo Estates only, and the form to raise one. */
  await page.goto('/desk/console/reports', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  const drafts = Number((await page.getByTestId('count-drafts').innerText()).match(/\d+/)?.[0] ?? '0')
  const form = page.getByTestId('raise-report-form')
  await expect(form).toBeVisible()
  await form.getByRole('radio').first().check()
  await form.getByRole('combobox').click()
  await page.getByRole('option', { name: /^Deal: / }).first().click()
  await form.getByLabel('Your grounds').fill('Demo desk grounds: the buyer changed the payer twice.')
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByText('Draft created').first()).toBeVisible()
  await page.goto('/desk/console/reports', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('count-drafts')).toContainText(String(drafts + 1))
  const reportLinks = await page.locator('[data-testid="report-drafts"] a').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
  expect(reportLinks.length).toBe(drafts + 1)
  expect(reportLinks.every((href) => href.startsWith('/desk/console/reports/'))).toBe(true)
  expect(await (await page.request.get('/desk/console/reports')).text()).not.toMatch(REALTY_DATA)

  /* A report page leads back to the desk's reports list, not the console home. */
  await page.goto(reportLinks[0] ?? '', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.locator('#main-content a[href="/desk/console/reports"]').first()).toBeAttached()

  /* The desk's record has the line, under the officer's name, on the console home and the client page. */
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('desk-activity')).toContainText('Drafted a report after flagging a suspicion')
  await page.goto(`/desk/clients/${ESTATES}`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('desk-activity')).toContainText('Drafted a report after flagging a suspicion')
  await expect(page.getByTestId('desk-activity')).toContainText(OFFICER)

  /* Demo Realty written into the session by hand: the officer only assists there, so no list and no form. */
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-managed-officer|${REALTY}`, domain: 'localhost', path: '/desk' }])
  for (const url of ['/desk/console/reports', '/desk/console/decisions', '/desk/console/matches']) {
    await page.goto(url, { waitUntil: 'networkidle' })
    await streamed(page)
    await expect(page.getByTestId('console-closed'), url).toBeVisible()
    await expect(page.getByTestId('raise-report-form'), url).toHaveCount(0)
    const body = await (await page.request.get(url)).text()
    expect(body, url).not.toMatch(REALTY_DATA)
    expect(body, url).not.toMatch(/raise-report-form|report-drafts|Demo desk grounds/)
  }
  /* The client page of a client the officer only assists at shows no line about a report. */
  const realtyPage = await (await page.request.get(`/desk/clients/${REALTY}`)).text()
  expect(realtyPage).not.toMatch(/Drafted a report|Marked a report|Recorded a report filing|Demo desk grounds/)

  /* Demo Realty's own officer finds no trace of the draft. */
  await signOut(page)
  await signInAs(page, 'officer')
  expect(await (await page.request.get('/console/reports')).text()).not.toMatch(/Demo desk grounds/)
})

test('the named managed officer raises a report from the client decision and party pages, and reads no document of another organisation', async ({ page, context }) => {
  const { deals } = seed()
  await signInAs(page, 'managed-officer')
  await openEstates(page)
  await page.goto('/desk/console/reports', { waitUntil: 'networkidle' })
  await streamed(page)
  const drafts = Number((await page.getByTestId('count-drafts').innerText()).match(/\d+/)?.[0] ?? '0')

  /* The decision page of the client's deal: the report is about this deal, so there is no subject to choose. */
  await page.goto(`/desk/console/decisions/${deals['estates'] ?? ''}`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  const onDeal = page.getByTestId('raise-report-form')
  await expect(onDeal.getByRole('combobox')).toHaveCount(0)
  await expect(page.locator('#raise a[href="/desk/console/reports"]')).toBeVisible()
  await onDeal.getByRole('radio').first().check()
  await onDeal.getByLabel('Your grounds').fill('Demo desk grounds from the decision page.')
  await page.locator('#raise').getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByText('Draft created').first()).toBeVisible()

  /* The party page of the client's buyer. */
  await page.goto('/desk/console/parties', { waitUntil: 'networkidle' })
  await streamed(page)
  const partyHref = await page.locator('#main-content a[href^="/desk/console/parties/"]').first().getAttribute('href')
  await page.goto(partyHref ?? '', { waitUntil: 'networkidle' })
  await streamed(page)
  const onParty = page.getByTestId('raise-report-form')
  await onParty.getByRole('radio').last().check()
  await onParty.getByLabel('Your grounds').fill('Demo desk grounds from the party page.')
  await page.locator('#raise').getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByText('Draft created').first()).toBeVisible()

  await page.goto('/desk/console/reports', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('count-drafts')).toContainText(String(drafts + 2))
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('desk-activity')).toContainText('Drafted a report after flagging a suspicion')

  /* A document of a Demo Realty party, asked for through the desk with Demo Estates open: the same empty 404 as any unknown document. */
  const realty = realtyDocument()
  const asked = await page.request.get(`/desk/console/parties/${realty.partyId}/documents/${realty.sha256}`)
  expect(asked.status()).toBe(404)
  expect((await asked.body()).length).toBe(0)
  /* Demo Realty written into the session by hand: the officer only assists there, so no form, no document. */
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-managed-officer|${REALTY}`, domain: 'localhost', path: '/desk' }])
  expect((await page.request.get(`/desk/console/parties/${realty.partyId}/documents/${realty.sha256}`)).status()).toBe(404)
  await page.goto(`/desk/console/decisions/${deals['marinaGate'] ?? ''}`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('raise-report-form')).toHaveCount(0)
  expect(await (await page.request.get(`/desk/console/decisions/${deals['marinaGate'] ?? ''}`)).text()).not.toMatch(/raise-report-form|Demo desk grounds/)

  /* Demo Realty's own officer finds no trace of either draft. */
  await signOut(page)
  await signInAs(page, 'officer')
  expect(await (await page.request.get('/console/reports')).text()).not.toMatch(/Demo desk grounds from the/)
})

test('the named managed officer opens a document the client buyer uploaded, each read written first, and nobody else gets it', async ({ page, context }) => {
  const doc = estatesDocument()
  const address = `/desk/console/parties/${doc.partyId}/documents/${doc.sha256}`
  await signInAs(page, 'managed-officer')
  await openEstates(page)
  await page.goto(`/desk/console/parties/${doc.partyId}`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  /* The seed's buyer submitted their link and was screened: the desk shows the screening, not "not screened yet". */
  await expect(page.getByTestId('screenings').locator(':scope > li')).not.toHaveCount(0)
  await expect(page.locator('#main-content')).not.toContainText('This party has not been screened yet.')
  const reads = eventCount(ESTATES, 'document.read')
  const logged = eventCount(DESK, 'desk.document_read')
  const link = page.getByTestId('open-document').first()
  await expect(link).toHaveAttribute('href', address)

  /* A download named by its hash, never shown inside the app. The read is on the client's record, and the desk's record says the desk read it. */
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
  expect(download.suggestedFilename()).toBe(`${doc.sha256.slice(0, 16)}.pdf`)
  const bytes = fs.readFileSync((await download.path()) ?? '')
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(doc.sha256)
  await expect.poll(() => eventCount(ESTATES, 'document.read')).toBe(reads + 1)
  await expect.poll(() => eventCount(DESK, 'desk.document_read')).toBe(logged + 1)
  const response = await page.request.get(address, { maxRedirects: 0 })
  expect(response.status()).toBe(200)
  expect(response.headers()['content-disposition']).toMatch(/^attachment/)
  expect(response.headers()['x-content-type-options']).toBe('nosniff')
  await expect.poll(() => eventCount(ESTATES, 'document.read')).toBe(reads + 2)

  /* A HEAD sends no bytes, so it is no read: 405, and nothing is written. */
  expect((await page.request.head(address, { maxRedirects: 0 })).status()).toBe(405)
  /* The console's own route is for Demo Estates' own officers: the managed officer gets the empty 404 there. */
  const viaConsole = await page.request.get(`/console/parties/${doc.partyId}/documents/${doc.sha256}`, { maxRedirects: 0 })
  expect(viaConsole.status()).toBe(404)
  /* With no client open in the session, the desk route answers the same empty 404. */
  await context.clearCookies({ name: 'il_desk_client' })
  const closed = await page.request.get(address, { maxRedirects: 0 })
  expect(closed.status()).toBe(404)
  expect((await closed.body()).length).toBe(0)

  /* Outside the client's compliance: an empty 404 on both routes, and nothing is written. */
  for (const persona of ['agent', 'officer', 'owner', 'developer-owner', 'platform-admin'] as const) {
    await signOut(page)
    await signInAs(page, persona)
    for (const url of [address, `/console/parties/${doc.partyId}/documents/${doc.sha256}`]) {
      const answer = await page.request.get(url, { maxRedirects: 0 })
      expect(answer.status(), `${persona} ${url}`).toBe(404)
      expect((await answer.body()).length, `${persona} ${url}`).toBe(0)
    }
  }
  expect(eventCount(ESTATES, 'document.read')).toBe(reads + 2)
  expect(eventCount(DESK, 'desk.document_read')).toBe(logged + 2)
})

test('the named managed officer exports and downloads the client inspection pack through the desk', async ({ page }) => {
  await signInAs(page, 'managed-officer')
  await openEstates(page)
  const packId = await exportPack(page, '/desk/console')
  packs.estates = packId
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  await expect(page.locator('#main-content h1').first()).toHaveText('Pack for 1 November 2026 to 9 December 2026')
  expect(await (await page.request.get(page.url())).text()).not.toMatch(REALTY_DATA)
  const rootHash = (await page.getByTestId('inspection-root-hash').textContent())?.trim() ?? ''
  expect(rootHash).toMatch(/^[0-9a-f]{64}$/)
  const base = `/desk/console/inspection/${encodeURIComponent(packId)}`
  await expect(page.getByTestId('inspection-download-zip')).toHaveAttribute('href', `${base}/zip`)
  await expect(page.getByTestId('inspection-download-pdf')).toHaveAttribute('href', `${base}/pdf`)

  /* The ZIP verifies against the root hash recorded at export; the PDF index is a PDF. */
  const zip = await page.request.get(`${base}/zip`)
  expect(zip.status()).toBe(200)
  expect(zip.headers()['content-type']).toBe('application/zip')
  expect(zip.headers()['cache-control']).toContain('no-store')
  const bytes = new Uint8Array(await zip.body())
  const verified = await verifyInspectionZip(bytes, { expectedRootHash: rootHash })
  expect(verified.ok, verified.ok ? '' : verified.reason).toBe(true)
  const pdf = await page.request.get(`${base}/pdf`)
  expect(pdf.status()).toBe(200)
  expect(Buffer.from(await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-')

  /* The client's access log has the export and both downloads, under the managed officer's name. */
  await page.goto(base, { waitUntil: 'networkidle' })
  await streamed(page)
  const access = page.getByTestId('inspection-access').locator('li')
  await expect(access).toHaveCount(3)
  await expect(page.getByTestId('inspection-access')).toContainText(OFFICER)
  await expect(page.getByTestId('inspection-zip-hash')).toHaveText(createHash('sha256').update(bytes).digest('hex'))

  /* Listed on the client's inspection page, and written to the desk's record. */
  await page.goto('/desk/console/inspection', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.locator(`[data-testid="inspection-packs"] li[data-pack="${packId}"][data-intact="yes"]`)).toHaveCount(1)
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('desk-activity')).toContainText('Exported an inspection pack')
  await expect(page.getByTestId('desk-activity')).toContainText('Downloaded an inspection pack')
})

test('a pack never crosses organisations, and an officer who only assists gets none', async ({ page, context }) => {
  expect(packs.estates).not.toBeNull()
  const estatesPack = encodeURIComponent(packs.estates ?? '')

  /* Demo Realty's own officer exports a Demo Realty pack. */
  await signInAs(page, 'officer')
  packs.realty = await exportPack(page, '/console')
  const realtyPack = encodeURIComponent(packs.realty)
  /* Demo Estates' pack is not there for Demo Realty, on either surface. */
  for (const url of [`/console/inspection/${estatesPack}`, `/console/inspection/${estatesPack}/zip`, `/console/inspection/${estatesPack}/pdf`, `/desk/console/inspection/${estatesPack}/zip`]) {
    expect((await page.request.get(url)).status(), url).toBe(404)
  }

  /* The managed officer, in Demo Estates' console, gets nothing of Demo Realty's pack. */
  await signOut(page)
  await signInAs(page, 'managed-officer')
  await openEstates(page)
  for (const url of [`/desk/console/inspection/${realtyPack}`, `/desk/console/inspection/${realtyPack}/zip`, `/desk/console/inspection/${realtyPack}/pdf`]) {
    const response = await page.request.get(url)
    expect(response.status(), url).toBe(404)
    expect(await response.text(), url).not.toMatch(REALTY_DATA)
  }

  /* With Demo Realty written into the session by hand: assisting only, so the console stays closed and no pack comes out. */
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-managed-officer|${REALTY}`, domain: 'localhost', path: '/desk' }])
  await page.goto('/desk/console/inspection', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('console-closed')).toBeVisible()
  await expect(page.getByTestId('inspection-export')).toHaveCount(0)
  for (const url of [`/desk/console/inspection/${realtyPack}`, `/desk/console/inspection/${realtyPack}/zip`, `/desk/console/inspection/${realtyPack}/pdf`]) {
    const response = await page.request.get(url)
    expect(response.status() === 404 || /console-closed/.test(await response.text()), url).toBe(true)
    expect(response.headers()['content-type'] ?? '', url).not.toMatch(/zip|pdf/)
  }

  /* No refused request wrote to Demo Realty's access log: only its own export is there. */
  await signOut(page)
  await signInAs(page, 'officer')
  await page.goto(`/console/inspection/${realtyPack}`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('inspection-access').locator('li')).toHaveCount(1)
})

test('records of another organisation answer 404 in the client console, by any address', async ({ page }) => {
  await signInAs(page, 'managed-officer')
  await openEstates(page)
  const { deals, parties } = seed()
  const realtyDeal = deals['highRisk'] ?? ''
  const realtyParty = parties['demoHoldings'] ?? ''
  expect(realtyDeal).not.toBe('')
  expect(realtyParty).not.toBe('')
  for (const url of [`/desk/console/decisions/${realtyDeal}`, `/desk/console/parties/${realtyParty}`, `/desk/console/files/${realtyParty}/pdf`]) {
    const response = await page.request.get(url)
    expect(response.status(), url).toBe(404)
    expect(await response.text(), url).not.toMatch(REALTY_DATA)
  }
})

test('a policy upload through the desk saves only for the named officer, and only in the client in hand', async ({ page, context }) => {
  const form = (title: string) => ({ multipart: { title, ownerUserId: 'user-demo-estates-owner', reviewDue: '2027-12-01', body: 'Demo policy text.', basedOnVersionId: '' } })
  await signInAs(page, 'managed-officer')

  /* Demo Realty written into the session by hand: the officer only assists there, so nothing is saved. */
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-managed-officer|${REALTY}`, domain: 'localhost', path: '/desk' }])
  const refused = (await (await page.request.post('/desk/console/policies/record_keeping/save', form('Demo refused policy'))).json()) as { ok: boolean; code?: string }
  expect(refused).toMatchObject({ ok: false, code: 'not_permitted' })

  /* Demo Estates, opened from the desk: saved in Demo Estates' record and logged on the desk's. */
  await openEstates(page)
  const saved = (await (await page.request.post('/desk/console/policies/record_keeping/save', form('Demo desk policy'))).json()) as { ok: boolean }
  expect(saved.ok).toBe(true)
  await page.goto('/desk/console/policies/record_keeping', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.locator('#main-content')).toContainText('Demo desk policy')
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('desk-activity')).toContainText('Saved a policy version')

  /* Demo Realty's own officer finds neither policy. */
  await signOut(page)
  await signInAs(page, 'officer')
  const realty = await (await page.request.get('/console/policies/record_keeping')).text()
  expect(realty).not.toMatch(/Demo (refused|desk) policy/)
})

test('the client console screens hold at 390 and 1440 px', async ({ page }) => {
  test.setTimeout(120_000)
  await signInAs(page, 'managed-officer')
  await openEstates(page)
  await page.goto('/desk/console/parties', { waitUntil: 'networkidle' })
  await streamed(page)
  const party = (await page.locator('[data-testid="parties"] li a').first().getAttribute('href')) ?? ''
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await streamed(page)
  /* The record pages reached from the client's queue: a report and a match when the queue has them, and the client's deal. */
  const fromQueue = await page.locator('[data-testid="console-queue"] a[href^="/desk/console/"]').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
  const report = fromQueue.find((href) => href.startsWith('/desk/console/reports/'))
  const match = fromQueue.find((href) => href.startsWith('/desk/console/matches/'))
  expect(report).toBeDefined()
  const urls = ['/desk/console', ...CLIENT_PAGES, party, '/desk/console/policies/sanctions', '/desk/console/reused', `/desk/console/decisions/${seed().deals['estates'] ?? ''}`, report ?? '']
  if (match !== undefined) urls.push(match)
  if (packs.estates !== null) urls.push(`/desk/console/inspection/${encodeURIComponent(packs.estates)}`)
  /* The party whose uploaded document the officer reads, with "Raise a report" below it, and the desk's framed 404. */
  urls.push(`/desk/console/parties/${estatesDocument().partyId}`, '/desk/no-such-page')
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const url of urls) await fitsDesktop(page, url)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const url of urls) await fitsPhone(page, url)
})
