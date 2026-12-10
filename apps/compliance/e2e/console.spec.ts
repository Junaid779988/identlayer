/**
 * The compliance console (M4 part one), through the running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3102 E2E_DATA_NAME=console-e2e NEXT_DIST_DIR=.next-console-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3102' \
 *   node_modules/.bin/playwright test --project=console
 *
 * Acceptance (brief section 18, M4):
 *  - AED 60,000 in cash on a freehold deal gives a REAR draft in the console.
 *    The second agent types the payment on the workspace deal page (Harbour
 *    Row), and the officer finds the draft. The seeded Creek Vista draft is
 *    then taken from draft to ready to filed.
 *  - A partial match is in the queue with its deadline state, and the call
 *    "partial" puts a report with the pack's day count in the queue.
 *  - A high rating keeps "proceed" closed until the enhanced checks are on record.
 *  - Nobody outside compliance (agents, viewer, developers, a managed officer,
 *    platform staff) is sent anything of any console address, in the page or
 *    the router payload, and an officer's server action replayed by someone
 *    else is refused and records nothing.
 */
import { expect as baseExpect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { holdsDesktopLayout, signInAs, type PersonaId, streamed } from './helpers'

interface Seed {
  deals: Record<'marinaGate' | 'creekVista' | 'palmCourt' | 'harbourRow' | 'cleared' | 'declined' | 'highRisk' | 'estates', string>
  parties: Record<'demoHoldings' | 'creekVistaBuyer' | 'palmCourtBuyer' | 'harbourRowBuyer' | 'highRiskBuyer', string>
}

function seed(): Seed {
  return JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'seed.json'), 'utf8')) as Seed
}

/** Ids of every report in this run's store, read from the data file. */
function reportIds(): string[] {
  const data = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'local.json'), 'utf8')) as Record<string, unknown>
  const found: string[] = []
  const walk = (value: unknown, key: string): void => {
    if (Array.isArray(value)) {
      if (key === 'reports') for (const row of value) if (typeof (row as { id?: unknown }).id === 'string') found.push((row as { id: string }).id)
      value.forEach((item) => walk(item, key))
    } else if (value !== null && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) walk(child, name)
    }
  }
  walk(data, '')
  return found
}

/** How many rows a collection holds in this run's store, across organisations. */
function rowCount(collection: string): number {
  const data = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'local.json'), 'utf8')) as Record<string, unknown>
  let count = 0
  const walk = (value: unknown, key: string): void => {
    if (Array.isArray(value)) {
      if (key === collection) count += value.length
      value.forEach((item) => walk(item, key))
    } else if (value !== null && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) walk(child, name)
    }
  }
  walk(data, '')
  return count
}

/** A Demo Realty party whose source of funds names an uploaded document, read from this run's store. */
function uploadedDocument(): { partyId: string; sha256: string } {
  const data = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'local.json'), 'utf8')) as { collections: { sourceOfFunds?: { orgId: string; partyId: string; documentPaths: string[] }[] } }
  for (const row of data.collections.sourceOfFunds ?? []) {
    const match = row.orgId === 'org-demo-realty' ? /\/([0-9a-f]{64})\.pdf$/.exec(row.documentPaths[0] ?? '') : null
    if (match?.[1] !== undefined) return { partyId: row.partyId, sha256: match[1] }
  }
  throw new Error('The seed has no uploaded document at Demo Realty')
}

/** How many events of one kind this run's store holds. */
function eventCount(kind: string): number {
  const data = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'local.json'), 'utf8')) as { collections: { events?: { kind: string }[] } }
  return (data.collections.events ?? []).filter((event) => event.kind === kind).length
}

test.setTimeout(180_000)
/* The dev server compiles as it goes, so the first look at a screen can be slow. */
const expect = baseExpect.configure({ timeout: 20_000 })

const heading = (page: Page) => page.locator('#main-content h1')

/** Nothing wider than the screen. */
async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${page.url()} scrolls sideways`).toBeLessThanOrEqual(0)
}

test.describe('the console for a named officer', () => {
  test('home shows the queue ordered by deadline, with counts', async ({ page }) => {
    await signInAs(page, 'officer')
    await expect(heading(page)).toContainText('Sara Demo')
    const queue = page.getByTestId('queue')
    await expect(queue.locator('> li').first()).toBeVisible()
    for (const id of ['summary-urgent', 'summary-cleared', 'summary-reports']) await expect(page.getByTestId(id)).toBeVisible()
    /* The "All" view link carries the length of the whole queue (console pass: it replaced the waiting tile). */
    const all = page.getByRole('navigation', { name: 'Queue views' }).getByRole('link', { name: /^All/ })
    const waiting = Number((await all.innerText()).match(/\d+/)?.[0] ?? '0')
    expect(waiting).toBeGreaterThan(0)

    /* The full queue holds every item, in deadline order: "without delay" and dated items first, "not confirmed" after. */
    await page.goto('/console/queue')
    await streamed(page)
    await expect(heading(page)).toHaveText('Queue')
    const rows = page.getByTestId('queue').locator('> li')
    await expect(rows).toHaveCount(waiting)
    const kinds = await rows.evaluateAll((items) =>
      items.map((item) => {
        const badge = item.querySelector('[data-deadline]')
        return badge?.getAttribute('data-deadline') ?? (item.textContent?.includes('File without delay') ? 'without-delay' : 'none')
      }),
    )
    const rank = (kind: string) => ({ 'without-delay': 0, due: 1, 'not-confirmed': 2, none: 3 })[kind] ?? 3
    const ranks = kinds.map(rank)
    expect(ranks, `queue order ${kinds.join(', ')}`).toEqual([...ranks].sort((a, b) => a - b))

    /* Filters narrow the queue to one kind. */
    await page.getByRole('navigation', { name: 'Show' }).getByRole('link', { name: /^Matches/ }).click()
    await expect(page).toHaveURL(/kind=match_review/)
    await expect(page.getByTestId('queue').locator('[data-kind]').first()).toBeVisible()
    for (const kind of await page.getByTestId('queue').locator('[data-kind]').evaluateAll((items) => items.map((item) => item.getAttribute('data-kind')))) expect(kind).toBe('match_review')
  })

  test('a partial match waits in the queue with its deadline state, and the call is recorded with its reason', async ({ page }) => {
    const { parties } = seed()
    await signInAs(page, 'officer')
    await page.goto('/console/queue?kind=match_review')
    await streamed(page)
    const palm = page.getByTestId('queue').locator('> li', { hasText: 'Palm Court' })
    await expect(palm).toHaveCount(1)
    /* A match that has had no call carries the deadline state the pack gives, here none until the call is made. */
    await expect(palm.getByRole('link', { name: /review/i })).toBeVisible()
    await palm.getByRole('link', { name: /review/i }).click()

    await expect(page).toHaveURL(new RegExp(`/console/matches/${parties.palmCourtBuyer}/`))
    await expect(page.getByTestId('party-record')).toBeVisible()
    await expect(page.getByTestId('list-entry')).toBeVisible()
    /* The list is named in words, never as a raw id. */
    const listName = await page.getByTestId('list-name').innerText()
    expect(listName.trim().length).toBeGreaterThan(3)
    expect(listName).not.toMatch(/^[a-z0-9_:-]+$/)
    await expect(page.getByTestId('matched-fields').locator('[data-field="name"]')).toBeVisible()

    /* A reason is required. */
    const form = page.getByTestId('match-decision-form')
    await form.getByRole('radio', { name: 'Partial match, more information needed' }).click()
    await page.getByRole('button', { name: 'Record call' }).click()
    await expect(form.getByText('Give your reason')).toBeVisible()

    await form.getByLabel('Reason').fill('Demo reason: name and year of birth agree, nationality differs. Asking the buyer for a second document.')
    await page.getByRole('button', { name: 'Record call' }).click()
    await expect(page.getByText('Call recorded').first()).toBeVisible()
    await expect(page.getByTestId('match-history')).toContainText('Demo reason: name and year of birth agree')

    /* The call created a report for the officer, with the pack's five business days. */
    await page.goto('/console/queue?kind=report')
    await streamed(page)
    const report = page.getByTestId('queue').locator('> li', { hasText: 'Palm Court' }).first()
    await expect(report).toBeVisible()
    await expect(report.locator('[data-deadline="due"]')).toContainText('5 business days')

    /* The call is an event on the audit log. */
    await page.goto('/console/audit')
    await streamed(page)
    await expect(page.getByTestId('audit-events')).toContainText(/match/i)
  })

  test('an agent records AED 60,000 in cash on a freehold deal, and a REAR draft appears in the console', async ({ page }) => {
    const { deals } = seed()
    /* Harbour Row is a freehold deal of the second agent with no report on it. */
    await signInAs(page, 'agent-2')
    await page.goto(`/app/deals/${deals.harbourRow}`)
    await streamed(page)
    /* The payment form opens from its button on the deal file. */
    await page.locator('summary').filter({ hasText: 'Record a payment', visible: true }).click()
    const form = page.getByTestId('record-payment').filter({ visible: true })
    await form.getByRole('radio', { name: 'Cash' }).click()
    await form.getByLabel('Amount in AED').fill('60,000')
    await page.getByRole('button', { name: 'Record payment' }).click()
    await expect(page.getByText('Payment recorded').first()).toBeVisible()
    /* The agent's page says nothing about a report. */
    await expect(page.locator('#main-content')).not.toContainText(/\bREAR\b|report/i)

    await page.context().clearCookies()
    await signInAs(page, 'officer')
    await page.goto('/console/reports')
    await streamed(page)
    const draft = page.getByTestId('report-drafts').locator('> li[data-report-type="REAR"]', { hasText: 'Harbour Row' })
    await expect(draft).toHaveCount(1)
    await expect(draft.locator('[data-deadline="not-confirmed"]')).toContainText('Deadline not confirmed')
    await draft.getByRole('link', { name: /open/i }).click()
    await expect(page.getByTestId('report-status')).toHaveAttribute('data-status', 'draft')
    await expect(page.getByTestId('report-payments')).toContainText('Cash')
    await expect(page.getByTestId('report-payments')).toContainText('60,000')
    /* And the home queue carries it. */
    await page.goto('/console/queue?kind=report')
    await streamed(page)
    await expect(page.getByTestId('queue').locator('> li', { hasText: 'Harbour Row' })).toHaveCount(1)
  })

  test('cash of AED 60,000 on a freehold deal gives a REAR draft, and nothing is filed until the officer records it', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.goto('/console/reports')
    await streamed(page)
    await expect(heading(page)).toHaveText('Reports')
    const draft = page.getByTestId('report-drafts').locator('> li[data-report-type="REAR"]', { hasText: 'Creek Vista' })
    await expect(draft).toHaveCount(1)
    /* The pack gives no confirmed deadline for a REAR: no date is invented. */
    await expect(draft.locator('[data-deadline="not-confirmed"]')).toContainText('Deadline not confirmed')
    await draft.getByRole('link', { name: /open/i }).click()

    await expect(page.getByTestId('report-status')).toHaveAttribute('data-status', 'draft')
    await expect(page.getByTestId('report-triggers')).toBeVisible()
    await expect(page.getByTestId('report-payments')).toContainText('Cash')
    await expect(page.getByTestId('report-payments')).toContainText('60,000')
    await expect(page.getByTestId('report-deadline')).toContainText('No source read so far confirms the deadline')

    await page.getByRole('button', { name: 'Mark ready to file' }).click()
    await expect(page.getByText('Report marked ready to file').first()).toBeVisible()
    await expect(page.getByTestId('report-status')).toHaveAttribute('data-status', 'ready')

    /* The goAML reference is typed by the officer. */
    const filed = page.getByTestId('mark-filed-form')
    await page.getByRole('button', { name: 'Mark as filed in goAML' }).click()
    await expect(filed.getByText('Enter the reference')).toBeVisible()
    await filed.getByLabel('Reference from goAML').fill('DEMO-GOAML-0702')
    await page.getByRole('button', { name: 'Mark as filed in goAML' }).click()
    await expect(page.getByText('Marked as filed in goAML').first()).toBeVisible()
    await expect(page.getByTestId('report-status')).toHaveAttribute('data-status', 'filed')
    await expect(page.getByTestId('filing-record')).toContainText('DEMO-GOAML-0702')
    /* The goAML day the officer gave is kept and shown beside the recording time (parity review, goaml_filed_on). */
    await expect(page.getByTestId('filing-record')).toContainText('Filed in goAML on')
    await expect(page.getByTestId('filing-record')).toContainText('Marked as filed')
    if (process.env['PARITY_SHOTS'] === '1') {
      const address = new URL(page.url()).pathname
      for (const width of [390, 1440]) {
        const context = await page.context().browser()!.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
        const other = await context.newPage()
        await signInAs(other, 'officer')
        await other.goto(address)
        await streamed(other)
        await other.getByTestId('filing-record').scrollIntoViewIfNeeded()
        const file = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'console', `report-filed-goaml-day-${width}.png`)
        await other.screenshot({ path: file })
        expect(fs.statSync(file).size).toBeLessThan(1.5 * 1024 * 1024)
        await context.close()
      }
    }
  })

  test('a high rating keeps "proceed" closed until the enhanced checks are on record', async ({ page }) => {
    const { deals, parties } = seed()
    await signInAs(page, 'officer')
    await page.goto(`/console/decisions/${deals.highRisk}`)
    await streamed(page)
    await expect(page.getByTestId('recommendation')).toContainText('Not ready to proceed')
    await expect(page.getByTestId('blockers').locator('[data-blocker="high_rating_needs_enhanced_checks"]')).toBeVisible()
    const proceed = page.getByTestId('decision-form').getByRole('radio', { name: /proceed/i })
    await expect(proceed).toBeDisabled()

    /* The party: every factor with its weight and source, the meter, and the checklist a high rating needs. */
    await page.goto(`/console/parties/${parties.highRiskBuyer}`)
    await streamed(page)
    await expect(page.getByTestId('rating-high').first()).toBeVisible()
    const factors = page.getByTestId('risk-factors').locator('> li')
    expect(await factors.count()).toBeGreaterThan(1)
    for (const factor of await factors.all()) {
      await expect(factor.getByTestId('factor-weight')).toHaveText(/\d/)
      await expect(factor.locator('[data-source]')).toHaveCount(1)
    }
    await expect(page.getByTestId('enhanced-checklist').locator('[data-check="recorded"]')).toHaveAttribute('data-done', 'false')

    const check = page.getByTestId('enhanced-check-form')
    await check.getByLabel('Check').fill('Demo check: second identity document seen in person')
    await check.getByLabel('What you found').fill('Demo finding: the document matches the record.')
    await page.getByRole('button', { name: 'Record check' }).click()
    await expect(page.getByText('Enhanced check recorded').first()).toBeVisible()
    await expect(page.getByTestId('enhanced-checklist').locator('[data-check="recorded"]')).toHaveAttribute('data-done', 'true')

    /* Source of wealth, recorded and then checked against documents. */
    const wealth = page.getByTestId('wealth-form')
    await wealth.getByRole('combobox').click()
    await page.getByRole('option', { name: 'Business income' }).click()
    await wealth.getByLabel('What the party told you').fill('Demo: sale of a family business in 2024.')
    await page.getByRole('button', { name: 'Record source of wealth' }).click()
    await expect(page.getByText('Source of wealth recorded').first()).toBeVisible()
    const wealthCard = page.getByTestId('funds-wealth')
    await wealthCard.getByLabel('What you checked').fill('Demo: sale agreement and bank statement read.')
    await page.getByRole('button', { name: 'Mark source of wealth as checked' }).click()
    await expect(page.getByText('Source of wealth marked as checked').first()).toBeVisible()

    /* Now proceeding is open, and the decision is recorded with its reason. */
    await page.goto(`/console/decisions/${deals.highRisk}`)
    await streamed(page)
    await expect(page.getByTestId('no-blockers')).toBeVisible()
    const open = page.getByTestId('decision-form').getByRole('radio', { name: 'Proceed after enhanced checks' })
    await expect(open).toBeEnabled()
    await open.click()
    await page.getByTestId('decision-form').getByLabel('Reason').fill('Demo reason: enhanced checks and source of wealth on record.')
    await page.getByRole('button', { name: 'Record decision' }).click()
    await expect(page.getByText('Decision recorded').first()).toBeVisible()
    await expect(page.getByTestId('decision-history')).toContainText('Demo reason: enhanced checks and source of wealth on record.')
  })

  test('monitoring and the audit log show their state', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.goto('/console/monitoring')
    await streamed(page)
    await expect(heading(page)).toHaveText('Monitoring')
    await expect(page.getByTestId('count-behind')).toBeVisible()
    /* A form with no fields but a sentence above its button keeps 24 px between them (brief 6.5), at both widths. */
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const rescreen = page.getByTestId('rescreen-form')
      const intro = await rescreen.locator('p').first().boundingBox()
      const button = await page.getByRole('button', { name: 'Screen again', exact: true }).boundingBox()
      expect(intro, `intro at ${width}`).not.toBeNull()
      expect(button, `button at ${width}`).not.toBeNull()
      expect(Math.round(button!.y - (intro!.y + intro!.height)), `gap above the rescreen button at ${width}`).toBeGreaterThanOrEqual(24)
    }

    await page.goto('/console/audit')
    await streamed(page)
    await expect(page.getByTestId('chain-status')).toHaveAttribute('data-chain', 'ok')
    await expect(page.getByTestId('chain-status')).toContainText('Record intact')
    await page.goto('/console/audit?subject=report')
    await streamed(page)
    const events = page.getByTestId('audit-events').locator('> li')
    await expect(events.first()).toBeVisible()
    await expect(page.getByTestId('audit-events')).toContainText(/report/i)
  })

  test('raises a report from the decision page and the party page, and opens a document the party uploaded', async ({ page }) => {
    const { deals } = seed()
    await signInAs(page, 'officer')
    const before = reportIds().length

    /* From the decision page: the report is about this deal, so the form asks only for the report and the grounds. */
    await page.goto(`/console/decisions/${deals.marinaGate}`)
    await streamed(page)
    const onDeal = page.getByTestId('raise-report-form')
    await expect(onDeal.getByRole('combobox')).toHaveCount(0)
    /* The sentence says plainly what is kept from everyone else: that a report exists, not "it", which could be the deal. */
    await expect(page.locator('#raise')).toContainText('The draft names this deal, and only compliance can see that a report exists.')
    await page.locator('#raise').getByRole('button', { name: 'Create draft' }).click()
    await expect(onDeal).toContainText('Choose a report')
    await onDeal.getByRole('radio').first().click()
    await onDeal.getByLabel('Your grounds').fill('Demo grounds from the decision page.')
    await page.locator('#raise').getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByText('Draft created', { exact: true }).first()).toBeVisible()
    await expect.poll(() => reportIds().length).toBe(before + 1)

    /* From the party page of a party who uploaded a document. */
    const doc = uploadedDocument()
    await page.goto(`/console/parties/${doc.partyId}`)
    await streamed(page)
    const onParty = page.getByTestId('raise-report-form')
    await onParty.getByRole('radio').last().click()
    await onParty.getByLabel('Your grounds').fill('Demo grounds from the party page.')
    await page.locator('#raise').getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByText('Draft created', { exact: true }).first()).toBeVisible()
    await expect.poll(() => reportIds().length).toBe(before + 2)

    /* The document: a download named by its hash, and each read written to the party's record first. */
    await page.goto(`/console/parties/${doc.partyId}`)
    await streamed(page)
    const reads = eventCount('document.read')
    const link = page.getByTestId('open-document').first()
    await expect(link).toHaveAttribute('href', `/console/parties/${doc.partyId}/documents/${doc.sha256}`)
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
    expect(download.suggestedFilename()).toBe(`${doc.sha256.slice(0, 16)}.pdf`)
    const bytes = fs.readFileSync((await download.path()) ?? '')
    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    await expect.poll(() => eventCount('document.read')).toBe(reads + 1)
    /* A HEAD sends no bytes, so it is no read: 405, and nothing is written. */
    const head = await page.request.head(`/console/parties/${doc.partyId}/documents/${doc.sha256}`, { maxRedirects: 0 })
    expect(head.status()).toBe(405)
    expect(eventCount('document.read')).toBe(reads + 1)

    /* Outside compliance, an empty 404, and nothing is written. */
    for (const persona of ['agent', 'viewer', 'developer-owner', 'managed-officer'] as const) {
      await signInAs(page, persona)
      const response = await page.request.get(`/console/parties/${doc.partyId}/documents/${doc.sha256}`, { maxRedirects: 0 })
      expect(response.status(), persona).toBe(404)
      expect((await response.body()).length, persona).toBe(0)
    }
    expect(eventCount('document.read')).toBe(reads + 1)
    /* The owner reads the console, so may open the document, and has no "Raise a report". */
    await signInAs(page, 'owner')
    await page.goto(`/console/parties/${doc.partyId}`)
    await streamed(page)
    await expect(page.getByTestId('open-document').first()).toBeVisible()
    await expect(page.getByTestId('raise-report-form')).toHaveCount(0)
  })

  test('the owner reads the console and cannot decide', async ({ page }) => {
    const { deals } = seed()
    await signInAs(page, 'owner')
    await page.goto(`/console/decisions/${deals.marinaGate}`)
    await streamed(page)
    await expect(heading(page)).toBeVisible()
    await expect(page.getByTestId('decision-form')).toHaveCount(0)
    await expect(page.getByText('You can read this. Decisions are recorded by the named compliance officer or their deputy.')).toBeVisible()
  })

  test('works at 390px and 1440px, and is reachable by keyboard with visible focus', async ({ page }) => {
    const { deals, parties } = seed()
    await signInAs(page, 'officer')
    /* With the party who uploaded a document (documents and "Raise a report") and the console's framed 404. */
    const routes = ['/console', '/console/queue', '/console/matches', '/console/parties', `/console/parties/${parties.demoHoldings}`, `/console/parties/${uploadedDocument().partyId}`, '/console/decisions', `/console/decisions/${deals.marinaGate}`, '/console/reports', '/console/monitoring', '/console/audit', '/console/no-such-page']
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      for (const route of routes) {
        await page.goto(route)
        await streamed(page)
        await expect(heading(page), route).toBeVisible()
        await noSidewaysScroll(page)
        if (width === 1440) await holdsDesktopLayout(page, route)
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/console/queue')
    await streamed(page)
    await expect(heading(page)).toBeVisible()
    /* Tab until a queue link has focus, then check the ring shows. */
    let reached = false
    for (let i = 0; i < 60 && !reached; i += 1) {
      await page.keyboard.press('Tab')
      reached = await page.evaluate(() => document.activeElement?.closest('[data-testid="queue"]') !== null && document.activeElement?.tagName === 'A')
    }
    expect(reached, 'a queue item is reachable by keyboard').toBe(true)
    const ring = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement as Element)
      return `${style.outlineStyle} ${style.outlineWidth} ${style.boxShadow}`
    })
    expect(ring, 'focus is visible').not.toBe('none 0px none')
    await page.keyboard.press('Enter')
    await expect(page).not.toHaveURL(/\/console\/queue$/)
  })
})

test.describe('no tipping off', () => {
  const OUTSIDERS = ['agent', 'agent-2', 'viewer', 'developer-owner', 'developer-member', 'managed-officer', 'platform-admin'] as const satisfies readonly PersonaId[]
  const REPORT_TYPES = /\b(REAR|STR|SAR|PNMR|CNMR)\b/
  const OFFICER_WORDS = /go\s?aml|suspici|ready to file|partial match|possible match|risk rating|rated high|enhanced check|Record decision|Record call|Audit log|match review/i

  function consolePaths(): string[] {
    const { deals, parties } = seed()
    return [
      '/console', '/console/queue', '/console/queue?kind=report', '/console/matches', '/console/parties', '/console/decisions', '/console/reports', '/console/monitoring', '/console/audit', '/console/audit?subject=report',
      `/console/parties/${parties.highRiskBuyer}`, `/console/parties/${parties.demoHoldings}`, `/console/decisions/${deals.highRisk}`, `/console/decisions/${deals.creekVista}`,
      `/console/matches/${parties.palmCourtBuyer}/DEMO-UN-0001`,
      ...reportIds().map((id) => `/console/reports/${id}`),
    ]
  }

  test('an officer action replayed by an agent or the owner is refused and records nothing', async ({ page, browser }) => {
    const { deals } = seed()
    await signInAs(page, 'officer')
    await page.goto(`/console/decisions/${deals.marinaGate}`)
    await streamed(page)
    const form = page.getByTestId('decision-form')
    await form.getByRole('radio', { name: 'Decline' }).click()
    await form.getByLabel('Reason').fill('Demo reason: replay check.')
    /* Catch the officer's own request on its way out and stop it there. */
    let captured: { url: string; headers: Record<string, string>; body: string } | null = null
    await page.route('**/console/decisions/**', async (route) => {
      const request = route.request()
      if (request.method() === 'POST' && request.headers()['next-action']) {
        captured = { url: request.url(), headers: request.headers(), body: request.postData() ?? '' }
        await route.abort()
        return
      }
      await route.continue()
    })
    await page.getByRole('button', { name: 'Record decision' }).click()
    await expect.poll(() => captured !== null).toBe(true)
    const sent = captured as unknown as { url: string; headers: Record<string, string>; body: string }
    const before = rowCount('decisions')

    for (const persona of ['agent', 'owner', 'viewer', 'managed-officer'] as const) {
      const context = await browser.newContext()
      const other = await context.newPage()
      await signInAs(other, persona)
      const response = await other.request.post(sent.url, {
        headers: { 'next-action': sent.headers['next-action'] ?? '', 'content-type': sent.headers['content-type'] ?? 'text/plain;charset=UTF-8', accept: 'text/x-component' },
        data: sent.body,
        maxRedirects: 0,
      })
      const text = await response.text()
      expect(text, `${persona} replay`).not.toMatch(/"ok":true/)
      expect(text, `${persona} replay`).toMatch(/not_permitted/)
      await context.close()
    }
    expect(rowCount('decisions')).toBe(before)
  })

  for (const persona of OUTSIDERS) {
    test(`${persona} asks for every console address and is sent nothing of it`, async ({ page }) => {
      await signInAs(page, persona)
      const ids = reportIds()
      expect(ids.length).toBeGreaterThan(0)
      for (const route of consolePaths()) {
        /* The address the person typed comes back in the router's own state. That echo is their own input: take out the ids they typed, then look for any other. */
        const typed = (route.split('?')[0] ?? route).split('/').filter((segment) => ids.includes(segment))
        const html = await page.request.get(route, { maxRedirects: 0 })
        /* The router's own request: Next answers a bare RSC header with a redirect, so it is followed with the state tree a browser sends. */
        const flight = await page.request.get(route, { headers: { RSC: '1', 'Next-Router-State-Tree': encodeURIComponent(JSON.stringify(['', {}])) } })
        expect(flight.headers()['content-type'], `${persona} ${route} router payload`).toContain('text/x-component')
        const pageText = await html.text()
        const flightText = await flight.text()
        expect(pageText, `${persona} ${route} page is not turned away`).toContain('not-for-you')
        expect(flightText, `${persona} ${route} router payload is not turned away`).toContain('not-for-you')
        let sent = [pageText, flightText].join('\n')
        for (const id of typed) sent = sent.replaceAll(id, 'TYPED-ID')
        expect(sent, `${persona} ${route} names a report type`).not.toMatch(REPORT_TYPES)
        expect(sent, `${persona} ${route} carries officer wording`).not.toMatch(OFFICER_WORDS)
        for (const id of ids) expect(sent.includes(id), `${persona} ${route} holds report id ${id}`).toBe(false)
        expect(sent, `${persona} ${route} carries a console page`).not.toMatch(/data-testid[^a-z]{1,6}(queue|matches-waiting|parties|decisions-waiting|report-drafts|audit-events|chain-status|risk-factors|decision-form)\b/)
      }
      /* A real report id and a made-up one get the same answer, so the address tells nobody that a report exists. */
      const answer = async (id: string) => {
        const response = await page.request.get(`/console/reports/${id}`, { maxRedirects: 0 })
        const html = (await response.text()).replaceAll(id, 'TYPED-ID')
        return { status: response.status(), turnedAway: html.includes('not-for-you'), title: html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '' }
      }
      expect(await answer(ids[0] ?? '')).toEqual(await answer('demo-99999'))
      /* In the browser, too: the calm page, no rail, no record. */
      await page.goto(`/console/reports/${ids[0]}`)
      await streamed(page)
      await expect(page.getByTestId('not-for-you')).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    })
  }
})
