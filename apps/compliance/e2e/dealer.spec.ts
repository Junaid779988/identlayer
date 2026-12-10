/**
 * The dealer workspace for precious metals and stones (M12), through the
 * running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3116 E2E_DATA_NAME=dealer-e2e NEXT_DIST_DIR=.next-dealer-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3116' \
 *   node_modules/.bin/playwright test --project=dealer
 *
 * Acceptance:
 *  - An individual paying AED 55,000 in cash gives an officer-only dealer
 *    report draft. Sales staff cannot tell: their pages for that sale use the
 *    same words as for a sale below the amount, and nothing they receive names
 *    a report.
 *  - A supplier file lists each sourcing requirement with its citation, and
 *    the parts with no confirmed rule as not confirmed.
 *  - A sales user cannot open the officer's routes.
 */
import { expect as baseExpect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { firstFocusInContentHasRing, holdsDesktopLayout, streamed } from './helpers'

interface Seed {
  dealer: Record<'saleBelowThreshold' | 'saleCash' | 'saleEntityWire' | 'saleCleared' | 'supplier' | 'supplierNew', string>
}
const seed = (): Seed => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'seed.json'), 'utf8')) as Seed

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)
/* The dev server compiles as it goes, so the first look at a screen can be slow. */
const expect = baseExpect.configure({ timeout: 30_000 })

const HOMES = { 'dealer-sales': '/dealer', 'dealer-officer': '/dealer/officer' } as const
const heading = (page: Page) => page.locator('#main-content h1').filter({ visible: true })
const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true })

/** Report types and the words of a check's findings, which must never reach sales staff. */
const REPORT_TYPES = /\b(REAR|DPMSR|STR|SAR|HRCA?|CNMR|PNMR|AIFT?|RFIT?)\b/
const FORBIDDEN = /go\s?aml|suspici|report|draft|\bfiling|deadline|\bmatch\b|possible match|\brisk\b|\brating\b|red flag|enhanced check|tipping/i

async function signInAs(page: Page, persona: keyof typeof HOMES) {
  await page.goto('/sign-in')
  await streamed(page)
  await page.locator(`button[data-persona="${persona}"]`).click()
  await page.waitForURL((url) => url.pathname === HOMES[persona], { timeout: 60_000 })
  await expect(heading(page)).toBeVisible()
}

/** Opens a route in the browser and collects the text of every document and data response it received. */
async function visitAndCollect(page: Page, route: string, ready: (page: Page) => ReturnType<Page['locator']> = heading): Promise<string> {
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
    if (new URL(response.url()).pathname.startsWith('/__nextjs')) return ''
    if (type === 'document' || type === 'fetch' || contentType.includes('text/x-component') || contentType.includes('json')) return response.text().catch(() => '')
    return ''
  }
  const listener = (request: import('@playwright/test').Request) => void bodies.push(read(request))
  page.on('requestfinished', listener)
  await page.goto(route)
  await streamed(page)
  await expect(ready(page)).toBeVisible()
  await page.waitForLoadState('networkidle')
  page.off('requestfinished', listener)
  for (const headers of [{ RSC: '1' }, { RSC: '1', 'Next-Router-Prefetch': '1' }] as Record<string, string>[]) bodies.push(page.request.get(route, { headers, maxRedirects: 0 }).then((answer) => answer.text()))
  return (await Promise.all(bodies)).join('\n')
}

function around(text: string, pattern: RegExp): string | null {
  const hit = pattern.exec(text)
  return hit === null ? null : text.slice(Math.max(0, hit.index - 80), hit.index + hit[0].length + 80)
}

/** What sales staff learn from a sale page: the status words, the stages, the next step and the record's lines. */
async function vocabulary(page: Page): Promise<string[]> {
  const pills = await page.locator('#main-content [data-status]').filter({ visible: true }).allInnerTexts()
  const next = await shown(page, 'sale-next').innerText()
  const spine = await page.locator('#main-content aside li p').filter({ visible: true }).allInnerTexts()
  return [...new Set([...pills, next, ...spine].map((text) => text.trim()).filter((text) => text !== '' && !/^\d/.test(text)))].sort()
}

async function recordSale(page: Page, input: { name: string; amount: string }): Promise<string> {
  await page.goto('/dealer/sales/new')
  await streamed(page)
  const form = shown(page, 'record-sale')
  await expect(form).toBeVisible()
  await form.getByLabel('Name').fill(input.name)
  await form.getByLabel('What was sold').fill('Demo gold bangles, 21 carat')
  await form.getByLabel('Amount in AED').fill(input.amount)
  await form.getByRole('radio', { name: 'Cash' }).check()
  await form.getByRole('button', { name: 'Record sale' }).click()
  await page.waitForURL(/\/dealer\/sales\/[^/]+$/, { timeout: 60_000 })
  await expect(shown(page, 'dealer-sale')).toBeVisible()
  return decodeURIComponent(new URL(page.url()).pathname.split('/').pop() ?? '')
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${page.url()} scrolls sideways`).toBeLessThanOrEqual(0)
}

const sales: { at: string; below: string } = { at: '', below: '' }

test.describe('the dealer report trigger, unseen by sales staff', () => {
  test('a cash sale of AED 55,000 and one of AED 54,000 read the same to sales staff', async ({ page }) => {
    await signInAs(page, 'dealer-sales')
    sales.at = await recordSale(page, { name: 'Demo Customer Atlas', amount: '55,000' })
    sales.below = await recordSale(page, { name: 'Demo Customer Birch', amount: '54,000' })

    await page.goto(`/dealer/sales/${encodeURIComponent(sales.at)}`)
    await streamed(page)
    await expect(shown(page, 'dealer-sale')).toBeVisible()
    const atWords = await vocabulary(page)
    await page.goto(`/dealer/sales/${encodeURIComponent(sales.below)}`)
    await streamed(page)
    await expect(shown(page, 'dealer-sale')).toBeVisible()
    const belowWords = await vocabulary(page)
    expect(atWords).toEqual(belowWords)
    expect(atWords).toContain('With compliance')

    /* The whole page, not only the status words: with names, amounts, dates and hashes taken out, the two read the same. */
    const pageText = async (saleId: string) => {
      await page.goto(`/dealer/sales/${encodeURIComponent(saleId)}`)
      await streamed(page)
      await expect(shown(page, 'dealer-sale')).toBeVisible()
      const text = await page.locator('#main-content').innerText()
      return text.replace(/Demo Customer \w+/g, 'NAME').replace(/\b[0-9a-f]{8}\b/g, 'HASH').replace(/[\d,.:]+/g, '0')
    }
    expect(await pageText(sales.at)).toEqual(await pageText(sales.below))

    for (const route of [`/dealer/sales/${encodeURIComponent(sales.at)}`, '/dealer', '/dealer/customers']) {
      const sent = await visitAndCollect(page, route)
      expect(around(sent, REPORT_TYPES), `${route} names a report type`).toBeNull()
      expect(around(sent, FORBIDDEN), `${route} uses report or risk wording`).toBeNull()
    }
  })

  test('the officer sees the draft, why it was raised, and a deadline marked not confirmed', async ({ page }) => {
    await signInAs(page, 'dealer-officer')
    const row = shown(page, 'dealer-report').filter({ has: page.locator(`[href$="${encodeURIComponent(sales.at)}"]`) })
    await expect(row).toHaveAttribute('data-type', 'DPMSR')
    await expect(shown(page, 'dealer-report').filter({ has: page.locator(`[href$="${encodeURIComponent(sales.below)}"]`) })).toHaveCount(0)
    await expect(row.locator('[data-deadline="not-confirmed"]')).toBeVisible()

    await row.getByRole('link').click()
    await expect(shown(page, 'dealer-officer-sale')).toBeVisible()
    const report = shown(page, 'officer-report')
    await expect(report).toHaveAttribute('data-type', 'DPMSR')
    await expect(report).toHaveAttribute('data-status', 'draft')
    await expect(report.locator('[data-deadline="not-confirmed"]')).toBeVisible()
    await expect(report.locator('[data-source="DP-192"]')).toBeVisible()

    await page.goto(`/dealer/officer/sales/${encodeURIComponent(sales.below)}`)
    await streamed(page)
    await expect(shown(page, 'reports-empty')).toBeVisible()
  })
})

test.describe('gold supplier files', () => {
  test('list each sourcing requirement with its citation, and what is not confirmed', async ({ page }) => {
    await signInAs(page, 'dealer-officer')
    await page.goto('/dealer/officer/suppliers')
    await streamed(page)
    await expect(shown(page, 'supplier-list')).toBeVisible()
    /* Status is an icon plus words on every row, never the dot alone. */
    const rows = shown(page, 'supplier-list').locator(':scope > li')
    expect(await rows.count()).toBeGreaterThan(0)
    for (const row of await rows.all()) {
      const pill = row.locator('[data-status]')
      await expect(pill).toHaveCount(1)
      await expect(pill.locator('svg')).toBeVisible()
      await expect(pill).toHaveText(/\S/)
    }
    await page.getByRole('link', { name: /Demo Refining Supplies FZE/ }).click()
    await expect(shown(page, 'dealer-supplier')).toBeVisible()

    const requirements = shown(page, 'supplier-requirement')
    const count = await requirements.count()
    expect(count).toBeGreaterThan(10)
    for (let index = 0; index < count; index += 1) {
      const item = requirements.nth(index)
      const source = await item.getAttribute('data-source')
      expect(source, await item.getAttribute('data-requirement') ?? '').toMatch(/^GS-\d{3}$/)
      await expect(item.locator(`p[data-source="${source}"]`).first()).toContainText(source ?? '')
    }
    await expect(shown(page, 'supplier-documents')).toContainText('DEMO-COO-0001')
    const notConfirmed = shown(page, 'supplier-not-confirmed')
    await expect(notConfirmed).toContainText('open question 45')
    await expect(notConfirmed).toContainText('open question 86')
  })

  test('the officer records a check, and the file keeps it', async ({ page }) => {
    await signInAs(page, 'dealer-officer')
    await page.goto(`/dealer/officer/suppliers/${encodeURIComponent(seed().dealer.supplierNew)}`)
    await streamed(page)
    await expect(shown(page, 'dealer-supplier')).toBeVisible()
    const first = shown(page, 'supplier-requirement').first()
    await expect(first).toContainText('Not recorded')
    await first.locator('summary').click()
    await first.getByLabel('What you did and what you found').fill('Demo note: checked the supplier against the trade licence.')
    await first.getByRole('button', { name: 'Record check' }).click()
    await expect(first).toContainText('Done')
    await expect(first).toContainText('Demo note: checked the supplier')
  })
})

test.describe('sales staff and the officer routes', () => {
  test('a sales user cannot open any officer route', async ({ page }) => {
    await signInAs(page, 'dealer-sales')
    const { dealer } = seed()
    for (const route of ['/dealer/officer', `/dealer/officer/sales/${encodeURIComponent(dealer.saleCash)}`, '/dealer/officer/customers', '/dealer/officer/suppliers', `/dealer/officer/suppliers/${encodeURIComponent(dealer.supplier)}`]) {
      const sent = await visitAndCollect(page, route, (shownPage) => shownPage.getByTestId('not-for-you'))
      expect(around(sent, REPORT_TYPES), `${route} names a report type`).toBeNull()
      expect(sent).not.toContain('Demo Refining Supplies')
    }
    /* No rail link to the officer pages either. */
    await page.goto('/dealer')
    await streamed(page)
    await expect(page.locator('a[href="/dealer/officer"]')).toHaveCount(0)
  })

  test('works at 390 pixels wide', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signInAs(page, 'dealer-sales')
    await noSidewaysScroll(page)
    await page.goto(`/dealer/sales/${encodeURIComponent(seed().dealer.saleCash)}`)
    await streamed(page)
    await expect(shown(page, 'dealer-sale')).toBeVisible()
    await noSidewaysScroll(page)
    await signInAs(page, 'dealer-officer')
    await page.goto(`/dealer/officer/suppliers/${encodeURIComponent(seed().dealer.supplier)}`)
    await streamed(page)
    await expect(shown(page, 'dealer-supplier')).toBeVisible()
    await noSidewaysScroll(page)
  })

  test('holds the desktop layout at 1440 pixels wide, with a focus ring from the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const { saleCash, supplier } = seed().dealer
    const pages = {
      'dealer-sales': ['/dealer', '/dealer/sales/new', `/dealer/sales/${encodeURIComponent(saleCash)}`, '/dealer/customers'],
      'dealer-officer': ['/dealer/officer', `/dealer/officer/sales/${encodeURIComponent(saleCash)}`, '/dealer/officer/customers', '/dealer/officer/suppliers', `/dealer/officer/suppliers/${encodeURIComponent(supplier)}`],
    } as const
    for (const persona of ['dealer-sales', 'dealer-officer'] as const) {
      await signInAs(page, persona)
      for (const route of pages[persona]) {
        await page.goto(route)
        await streamed(page)
        await expect(heading(page)).toBeVisible()
        await page.waitForLoadState('networkidle')
        await holdsDesktopLayout(page, route)
      }
      await page.goto(pages[persona][0])
      await streamed(page)
      await expect(heading(page)).toBeVisible()
      await firstFocusInContentHasRing(page, pages[persona][0])
    }
  })
})
