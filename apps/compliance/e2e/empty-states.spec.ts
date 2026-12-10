/**
 * Surfaces pass (10 December 2026): empty states with one button to create
 * the record (brief 6.7), and the file spine on the dealer officer's
 * supplier file. It runs on its own server, on a fresh seed (no API keys, no
 * webhook endpoints, no inspection packs):
 *
 *   NEXT_DIST_DIR=.next-surfaces node_modules/.bin/next build
 *   E2E_PORT=3382 E2E_DATA_NAME=surfaces-empty NEXT_DIST_DIR=.next-surfaces \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=empty-states
 *
 * Which empty states carry a button, and why the rest do not, is listed in
 * src/test/empty-states.test.ts. With EMPTY_SHOTS=1 it saves the screens to
 * docs/screens/<surface> at 390 and 1440, device scale factor 2, each under
 * 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { seedInfo, signInAs, streamed } from './helpers'

const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024
const SHOTS = process.env['EMPTY_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

async function signedIn(browser: Browser, persona: Parameters<typeof signInAs>[1], width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

/** One section of the page, as it reads on the screen. */
async function shot(target: Locator, surface: string, name: string, width: number): Promise<void> {
  if (!SHOTS) return
  const dir = path.join(SCREENS, surface)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${name}-${width}.png`)
  /* A section shot: the phone's sticky top bar would sit over it, so sticky and fixed bars stay in the flow for the picture. */
  await target.page().evaluate(() => {
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      const position = getComputedStyle(element).position
      if (position === 'sticky' || position === 'fixed') element.style.position = 'static'
    }
  })
  await target.scrollIntoViewIfNeeded()
  await target.screenshot({ path: file })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

test.describe.configure({ mode: 'serial' })

test('API keys and webhook endpoints: an empty list has one button, the form toggle centred under it', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'owner', width)
    await open(page, '/app/settings/api')

    for (const [section, empty, label, testId] of [
      ['#keys', 'No API keys yet.', 'Make a key', 'create-key-disclosure'],
      ['#webhooks', 'No webhook endpoints yet.', 'Add an endpoint', 'create-endpoint-disclosure'],
    ] as const) {
      const box = page.locator(section)
      const sentence = box.getByText(empty)
      await expect(sentence).toBeVisible()
      /* One button with these words in the section, not the empty state's and the form's both. */
      await expect(box.getByText(label, { exact: true })).toHaveCount(1)
      const toggle = page.getByTestId(testId).locator('summary')
      /* Centred under the sentence (brief 6.7), within a pixel or two. */
      const [s, t] = [await sentence.boundingBox(), await toggle.boundingBox()]
      if (s === null || t === null) throw new Error('expected the sentence and the toggle')
      expect(Math.abs(s.x + s.width / 2 - (t.x + t.width / 2))).toBeLessThan(3)
      expect(t.y).toBeGreaterThan(s.y)
      await shot(box, 'api', section === '#keys' ? 'keys-empty' : 'webhooks-empty', width)
      await toggle.click()
      await expect.poll(() => page.getByTestId(testId).evaluate((node) => (node as HTMLDetailsElement).open)).toBe(true)
    }
    await context.close()
  }
})

test('the first key is shown once after it is made, though the list is no longer empty', async ({ browser }) => {
  const { context, page } = await signedIn(browser, 'owner', 1440)
  await open(page, '/app/settings/api')
  await page.getByTestId('create-key-disclosure').locator('summary').click()
  const form = page.getByTestId('create-key')
  await form.getByLabel('Name').fill('Demo empty state key')
  await form.getByRole('checkbox', { name: /deals.read/ }).check()
  await form.getByRole('button', { name: 'Make key' }).click()
  await expect(page.getByTestId('new-key')).toBeVisible()
  await expect(page.getByTestId('api-key')).toHaveCount(1)
  await page.getByTestId('new-key').getByRole('button', { name: 'I have copied it' }).click()
  await expect(page.getByTestId('new-key')).toHaveCount(0)
  await context.close()
})

test('API settings show no creating button to an agent, who may not make keys', async ({ browser }) => {
  const { context, page } = await signedIn(browser, 'agent', 1440)
  await open(page, '/app/settings/api')
  await expect(page.getByTestId('read-only')).toBeVisible()
  await expect(page.getByTestId('create-key-disclosure')).toHaveCount(0)
  await expect(page.getByTestId('create-endpoint-disclosure')).toHaveCount(0)
  await context.close()
})

test('inspection pack history: the empty state jumps to the export form', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, '/console/inspection')
    const history = page.locator('#packs')
    await expect(history.getByText('No packs yet.')).toBeVisible()
    const exportPack = history.getByTestId('empty-export-pack')
    await expect(exportPack).toHaveText('Export a pack')
    await shot(history, 'inspection', 'history-empty', width)
    await exportPack.click()
    await expect(page.getByTestId('inspection-export').locator('input:not([type="hidden"])').first()).toBeFocused()
    await expect(page.getByTestId('inspection-export')).toBeInViewport()
    await context.close()
  }
})

test("the dealer officer's supplier file has a file spine of its own entries, newest first", async ({ browser }) => {
  const { dealer } = seedInfo() as ReturnType<typeof seedInfo> & { dealer: { supplier: string } }
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'dealer-officer', width)
    await open(page, `/dealer/officer/suppliers/${dealer.supplier}`)
    const spine = page.getByTestId('supplier-spine')
    await expect(spine).toBeVisible()
    await expect(spine).toContainText('Supplier file opened')
    await expect(spine).toContainText('Chain of custody document added')
    const text = await spine.innerText()
    expect(text.indexOf('Chain of custody document added')).toBeLessThan(text.indexOf('Supplier file opened'))
    /* The hash in mono, 8 characters, with the way to expand it (brief 6.7). */
    await expect(spine.locator('.font-mono').first()).toHaveText(/^[0-9a-f]{8}/)
    /* The spine itself, not the column it sits in, which runs the page's full height at 1440. */
    await shot(spine.locator('> div').first(), 'dpms', 'supplier-spine', width)
    await context.close()
  }
})

test('sales staff never reach the supplier file or its spine', async ({ browser }) => {
  const { dealer } = seedInfo() as ReturnType<typeof seedInfo> & { dealer: { supplier: string } }
  const { context, page } = await signedIn(browser, 'dealer-sales', 1440)
  await open(page, `/dealer/officer/suppliers/${dealer.supplier}`)
  await expect(page.getByTestId('supplier-spine')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('Supplier file opened')
  await context.close()
})
