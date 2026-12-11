/**
 * The spacing pass, through the running app (10 December 2026):
 *
 * - Brief 6.5 "64 between page sections ... 24 between cards": the console
 *   home stacks its sections 64 apart and its queue's row cards 24 apart
 *   (`src/test/spacing.test.ts` holds every page root and card list in the
 *   source; this checks the drawn page).
 * - `/status`: brief 6.5 "Page padding: 48 on desktop, 32 on tablet, 20 on
 *   mobile" and "forms and reading columns up to 680px".
 * - Every `type="search"` field at 390 (the red flag picker, the developer's
 *   file search, the agent's deal search and the parties search) draws no
 *   browser clear button: `packages/ui/theme.css` hides
 *   `::-webkit-search-cancel-button` once for all of them. The check compares
 *   each field with text in it against the same field as `type="text"` (they
 *   must be the same pixels) and against the same field with the browser's
 *   button allowed back (they must differ, so the check can see a button).
 *
 * With SPACING_SHOTS=1 it also saves docs/screens/spacing at 390 and 1440.
 *
 * Browsers (surfaces pass, 11 December 2026): the search check runs in Chromium
 * only. The Playwright installed with this repository's environment has
 * Chromium and its headless shell (`/opt/pw-browsers`) and no WebKit or
 * Firefox, and installing them was out of bounds. `docs/STATUS.md` says how to
 * add them.
 *
 * It runs on its own server, port and data directory:
 *
 *   NEXT_DIST_DIR=.next-spacing node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3382'
 *   E2E_PORT=3382 E2E_DATA_NAME=spacing-e2e NEXT_DIST_DIR=.next-spacing E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=spacing
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { signInAs, streamed, type PersonaId } from './helpers'

test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

const SHOTS = process.env['SPACING_SHOTS'] === '1'
const ROOT = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'spacing')
const MAX_BYTES = 1_500_000

async function open(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'networkidle' })
  await streamed(page)
}

async function phone(browser: Browser, width: 390 | 1440 = 390): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
  return context.newPage()
}

const rowGap = (locator: Locator): Promise<string> => locator.evaluate((element) => getComputedStyle(element).rowGap)

/** Four search fields and how to reach each one. */
const SEARCH_FIELDS: Array<{ name: string; persona: PersonaId; go: (page: Page) => Promise<Locator> }> = [
  {
    name: 'red-flag-picker-search',
    persona: 'csp-officer',
    go: async (page) => {
      await open(page, '/provider/officer')
      await page.locator('#main-content a[href^="/provider/officer/"]').first().click()
      await page.waitForURL(/\/provider\/officer\/[^/]+$/)
      await streamed(page)
      await page.getByTestId('record-red-flag').filter({ visible: true }).locator('summary').click()
      return page.getByTestId('red-flag-form').filter({ visible: true }).getByTestId('pick-flagId-search')
    },
  },
  {
    name: 'developer-file-search',
    persona: 'developer-owner',
    go: async (page) => {
      await open(page, '/developer')
      return page.locator('#file-query')
    },
  },
  {
    name: 'deal-search',
    persona: 'agent',
    go: async (page) => {
      await open(page, '/app/deals')
      return page.locator('#deal-search')
    },
  },
  {
    name: 'party-search',
    persona: 'agent',
    go: async (page) => {
      await open(page, '/app/parties')
      return page.locator('#party-search')
    },
  },
]

const SHOW_BUTTON = 'input[type="search"]::-webkit-search-cancel-button { -webkit-appearance: searchfield-cancel-button !important; appearance: auto !important; }'

async function noClearButton(page: Page, field: Locator, label: string): Promise<void> {
  await expect(field, label).toHaveAttribute('type', 'search')
  await field.scrollIntoViewIfNeeded()
  await field.fill('Demo')
  await field.focus()
  await field.hover()
  await page.waitForTimeout(150)
  const shipped = await field.screenshot({ caret: 'hide', animations: 'disabled' })

  await page.evaluate((css) => {
    const style = document.createElement('style')
    style.id = 'spacing-show-cancel'
    style.textContent = css
    document.head.append(style)
  }, SHOW_BUTTON)
  await page.waitForTimeout(150)
  const withButton = await field.screenshot({ caret: 'hide', animations: 'disabled' })
  await page.evaluate(() => document.getElementById('spacing-show-cancel')?.remove())

  await field.evaluate((element) => ((element as HTMLInputElement).type = 'text'))
  await page.waitForTimeout(150)
  const asText = await field.screenshot({ caret: 'hide', animations: 'disabled' })
  await field.evaluate((element) => ((element as HTMLInputElement).type = 'search'))

  expect(withButton.equals(shipped), `${label}: the browser would draw a clear button here, so the check can see one`).toBe(false)
  expect(asText.equals(shipped), `${label}: drawn exactly as a plain text field, with no clear button`).toBe(true)
}

test.describe('search fields at 390', () => {
  for (const item of SEARCH_FIELDS) {
    test(`${item.name} shows no browser clear button`, async ({ browser }) => {
      const page = await phone(browser)
      await signInAs(page, item.persona)
      const field = await item.go(page)
      await noClearButton(page, field, item.name)
      await page.context().close()
    })
  }
})

test.describe('/status (brief 6.5)', () => {
  test('20 of page padding at 390, a reading column of at most 680 at 1440, cards 24 apart', async ({ browser }) => {
    for (const width of [390, 1440] as const) {
      const page = await phone(browser, width)
      await open(page, '/status')
      const rows = page.getByTestId('status-rows')
      await expect(rows).toBeVisible()
      expect(await rowGap(rows)).toBe('24px')
      const column = rows.locator('xpath=..')
      const box = await column.boundingBox()
      expect(box).not.toBeNull()
      if (width === 390) {
        expect(Math.round(box?.x ?? 0)).toBe(20)
        expect(Math.round(box?.width ?? 0)).toBe(390 - 40)
      } else {
        expect(Math.round(box?.width ?? 0)).toBe(680)
        expect(Math.round(box?.x ?? 0)).toBe(Math.round((1440 - 680) / 2))
      }
      await page.context().close()
    }
  })
})

test.describe('console home (brief 6.5)', () => {
  test('sections 64 apart and row cards 24 apart', async ({ browser }) => {
    for (const width of [390, 1440] as const) {
      const page = await phone(browser, width)
      await signInAs(page, 'officer')
      await open(page, '/console')
      const summary = page.getByTestId('summary-urgent').filter({ visible: true })
      expect(await rowGap(summary.locator('xpath=../..'))).toBe('64px')
      const queue = page.getByTestId('queue').filter({ visible: true })
      if ((await queue.count()) > 0) expect(await rowGap(queue.first())).toBe('24px')
      await page.context().close()
    }
  })
})

test.describe('row cards drawn by hand (spacing review)', () => {
  /* The party page's lists are li row cards drawn by hand (rounded-row, border, canvas), not RowCard; they were 12 apart. */
  test('a console party page spaces its row card lists 24 apart', async ({ browser }) => {
    for (const width of [390, 1440] as const) {
      const page = await phone(browser, width)
      await signInAs(page, 'officer')
      await open(page, '/console/parties')
      const hrefs = [...new Set(await page.locator('a[href^="/console/parties/"]').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? '')))].filter(Boolean)
      expect(hrefs.length).toBeGreaterThan(0)
      let seen = 0
      /* Party pages in turn until one draws at least one of these lists. */
      for (const href of hrefs.slice(0, 8)) {
        await open(page, href)
        for (const id of ['screenings', 'party-matches', 'ownership-tree', 'enhanced-checklist']) {
          const list = page.getByTestId(id).filter({ visible: true })
          if ((await list.count()) === 0) continue
          seen += 1
          expect(await rowGap(list.first()), `${id} on ${href} at ${String(width)}`).toBe('24px')
        }
        if (seen > 0) break
      }
      expect(seen).toBeGreaterThan(0)
      await page.context().close()
    }
  })
})

/* Screenshots ------------------------------------------------------------- */

async function shoot(browser: Browser, persona: PersonaId | null, name: string, go: (page: Page) => Promise<void>, anchor?: string): Promise<void> {
  fs.mkdirSync(ROOT, { recursive: true })
  for (const width of [390, 1440] as const) {
    const page = await phone(browser, width)
    if (persona !== null) await signInAs(page, persona)
    await go(page)
    await streamed(page)
    const file = path.join(ROOT, `${name}-${String(width)}.png`)
    await page.screenshot({ path: file, fullPage: true })
    /* Brief 6.12 and docs/screens/README.md: under 1.5 MB; a full page that would pass it is the window instead. */
    if (fs.statSync(file).size >= MAX_BYTES) {
      /* The window, framed so its first line sits just under the sticky top bar at 390, never cut by it. */
      await page.evaluate((selector) => {
        let bar = 0
        for (const node of document.querySelectorAll('body *')) {
          const style = getComputedStyle(node)
          if (style.position !== 'sticky' && style.position !== 'fixed') continue
          const rect = node.getBoundingClientRect()
          if (rect.top <= 1 && rect.width > window.innerWidth * 0.5 && rect.height < 200) bar = Math.max(bar, rect.bottom)
        }
        const anchor = selector === null ? null : document.querySelector(selector)
        const top = anchor === null ? 0 : anchor.getBoundingClientRect().top + window.scrollY - bar - 16
        window.scrollTo({ top: Math.max(0, top), behavior: 'instant' })
      }, anchor ?? null)
      await page.waitForTimeout(200)
      await page.screenshot({ path: file })
    }
    expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
    expect(fs.readFileSync(file).readUInt32BE(16), file).toBe(width * 2)
    await page.context().close()
  }
}

test.describe('screenshots', () => {
  test.skip(!SHOTS, 'Set SPACING_SHOTS=1 to take the screenshots')
  test('at 390 and 1440', async ({ browser }) => {
    test.setTimeout(600_000)
    await shoot(browser, null, 'status', (page) => open(page, '/status'))
    await shoot(browser, 'officer', 'console-home', (page) => open(page, '/console'))
    for (const item of SEARCH_FIELDS) {
      await shoot(browser, item.persona, item.name, async (page) => {
        const field = await item.go(page)
        /* "cash" matches red flags in the demo pack, so the picker shows a list under its search. */
        await field.fill(item.name === 'red-flag-picker-search' ? 'cash' : 'Demo')
      }, item.name === 'red-flag-picker-search' ? '[data-testid="record-red-flag"]' : undefined)
    }
  })
})
