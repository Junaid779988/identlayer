/**
 * The workspace pass, through the running app: the deals table view
 * remembered per person, link defaults, email preferences and the
 * brokerage logo on the buyer link, developer sign-up with its settings,
 * and the platform's managed desks. With SHOTS set it also takes the
 * screenshots of the new screens at 390 and 1440 into
 * docs/screens/workspace-settings.
 *
 * It runs on its own server, port and data directory:
 *
 *   NEXT_DIST_DIR=.next-workspace node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3335'
 *   E2E_PORT=3335 E2E_DATA_NAME=workspace-e2e NEXT_DIST_DIR=.next-workspace E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=workspace-settings
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { REPORT_WORDS, seedInfo, signInAs, streamed, type PersonaId } from './helpers'
import { solidPng } from './png'

test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true })

async function open(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'networkidle' })
  await streamed(page)
}

test.describe('deals: cards or table, remembered per person', () => {
  test('an agent switches to the dense table, and it stays for them and not for a colleague', async ({ page }) => {
    await signInAs(page, 'agent')
    await open(page, '/app/deals')
    await expect(shown(page, 'deals-board')).toHaveAttribute('data-view', 'cards')
    await expect(shown(page, 'deal-list').locator('> li').first()).toBeVisible()
    await page.getByRole('switch', { name: 'Dense table' }).click()
    await expect(shown(page, 'deals-board')).toHaveAttribute('data-view', 'table')
    const table = shown(page, 'deal-table').locator('table')
    await expect(table).toBeVisible()
    await expect(table.locator('tbody tr').first()).toBeVisible()
    /* Sorted by a column header, and still a table after a reload. */
    await table.getByRole('button', { name: /Price/ }).click()
    await open(page, '/app/deals')
    await expect(shown(page, 'deals-board')).toHaveAttribute('data-view', 'table')

    /* A colleague on the same browser still sees cards. */
    await signInAs(page, 'agent-2')
    await open(page, '/app/deals')
    await expect(shown(page, 'deals-board')).toHaveAttribute('data-view', 'cards')
    /* And the first agent still gets the table. */
    await signInAs(page, 'agent')
    await open(page, '/app/deals')
    await expect(shown(page, 'deals-board')).toHaveAttribute('data-view', 'table')
    expect(await page.locator('#main-content').innerText()).not.toMatch(REPORT_WORDS)
  })
})

test.describe('review: the new screens fit a 390 pixel phone', () => {
  test('no new screen scrolls sideways at 390', async ({ browser }) => {
    const pages: Array<[PersonaId, string, ((page: Page) => Promise<void>) | null]> = [
      ['agent', '/app/deals', async (page) => {
        if ((await shown(page, 'deals-board').getAttribute('data-view')) !== 'table') {
          await page.getByRole('switch', { name: 'Dense table' }).click()
          await expect(shown(page, 'deals-board')).toHaveAttribute('data-view', 'table')
        }
      }],
      ['owner', '/app/settings', null],
      ['developer-owner', '/developer/settings', null],
      ['platform-admin', '/admin/desks', null],
      ['platform-admin', '/admin', null],
      ['platform-admin', '/admin/operator', null],
    ]
    for (const [persona, url, then] of pages) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
      const page = await context.newPage()
      await signInAs(page, persona)
      await open(page, url)
      if (then !== null) await then(page)
      const width = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(width, `${url} as ${persona}`).toBeLessThanOrEqual(390)
      await context.close()
    }
  })
})

test.describe('workspace settings', () => {
  test('the owner sets the link lifetime and the email preferences', async ({ page }) => {
    await signInAs(page, 'owner')
    await open(page, '/app/settings')
    const link = shown(page, 'link-defaults-form')
    await expect(link.getByRole('radio', { name: /Three days/ })).toBeChecked()
    await link.getByRole('radio', { name: /One week/ }).click()
    await link.getByRole('button', { name: 'Save link lifetime' }).click()
    await expect(page.getByText('Link lifetime saved').first()).toBeVisible()
    await open(page, '/app/settings')
    await expect(shown(page, 'link-defaults-form').getByRole('radio', { name: /One week/ })).toBeChecked()

    const mail = shown(page, 'notifications-form')
    const updates = mail.getByRole('switch', { name: /Daily update/ })
    await expect(updates).toBeChecked()
    await updates.click()
    await mail.getByRole('button', { name: 'Save email preferences' }).click()
    await expect(page.getByText('Email preferences saved').first()).toBeVisible()
    await open(page, '/app/settings')
    await expect(shown(page, 'notifications-form').getByRole('switch', { name: /Daily update/ })).not.toBeChecked()
  })

  test('an agent reads the settings but cannot change them', async ({ page }) => {
    await signInAs(page, 'agent')
    await open(page, '/app/settings')
    const link = shown(page, 'link-defaults-form')
    await expect(link.getByRole('radio', { name: /One week/ })).toBeDisabled()
    await expect(link.getByRole('button', { name: 'Save link lifetime' })).toHaveCount(0)
    await expect(shown(page, 'notifications-form').getByRole('switch').first()).toBeDisabled()
    await expect(page.getByTestId('logo-form')).toHaveCount(0)
  })

  test('the owner uploads a logo; a file that is not a PNG or JPEG is refused; the buyer link shows the logo', async ({ page }) => {
    await signInAs(page, 'owner')
    await open(page, '/app/settings')
    const form = shown(page, 'logo-form')
    await form.locator('input[type="file"]').setInputFiles({ name: 'logo.svg', mimeType: 'image/png', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>') })
    await form.getByRole('button', { name: 'Upload logo' }).click()
    await expect(form.getByText('This is not a PNG or JPEG.', { exact: false })).toBeVisible()
    await expect(shown(page, 'logo-current').locator('img')).toHaveCount(0)

    await form.locator('input[type="file"]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: solidPng(320, 96) })
    await form.getByRole('button', { name: 'Upload logo' }).click()
    await expect(page.getByText('Logo saved').first()).toBeVisible()
    await expect(shown(page, 'logo-current').locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/)

    await page.context().clearCookies()
    await open(page, seedInfo().openLink.url.replace(/^https?:\/\/[^/]+/, ''))
    const logo = page.getByTestId('link-logo')
    await expect(logo).toBeVisible()
    expect(await logo.getAttribute('src')).toMatch(/^data:image\/png;base64,/)
  })
})

test.describe('developer organisations', () => {
  test('a developer signs up, lands on its settings and invites a viewer', async ({ page }) => {
    await open(page, '/sign-up')
    const form = page.getByTestId('sign-up-form')
    await form.getByLabel('Your name').fill('Demo Developer Hamad')
    await form.getByLabel('Work email').fill('hamad@skyline.demo')
    await form.getByLabel('Brokerage name').fill('Demo Skyline Developments')
    await form.getByRole('radio', { name: /A property developer/ }).click()
    await form.getByRole('button', { name: 'Create organisation' }).click()
    await page.waitForURL('**/developer/settings')
    await streamed(page)
    await expect(page.locator('#main-content')).toContainText('Demo Skyline Developments')
    await expect(shown(page, 'developer-billing')).toBeVisible()
    expect(await page.locator('#main-content').innerText()).not.toMatch(/AED\s*\d/)
    const invite = shown(page, 'developer-invite-form')
    await invite.getByLabel('Their work email').fill('viewer@skyline.demo')
    await shown(page, 'developer-invite').getByRole('button', { name: 'Send invitation' }).click()
    await expect(page.getByText('Invitation sent').first()).toBeVisible()
    /* The invitation waits until they accept it from the email (team pass); no member is made before that. */
    await expect(shown(page, 'developer-invite').getByTestId('invitation').filter({ hasText: 'Waiting' })).toHaveCount(1)
  })
})

test.describe('managed desks', () => {
  test('the platform creates a desk, adds a desk officer and assigns them; only they see the client', async ({ page }) => {
    await signInAs(page, 'platform-admin')
    await open(page, '/admin')
    await page.getByTestId('create-organisation').locator('summary').click()
    const create = shown(page, 'create-organisation-form')
    await create.getByRole('radio', { name: /Managed service/ }).click()
    await create.getByLabel('Organisation name').fill('Demo Second Desk')
    await create.getByLabel('First owner, full name').fill('Demo Desk Owner Noura')
    await create.getByLabel('First owner, email').fill('noura@second-desk.demo')
    await page.getByTestId('create-organisation').locator('button[type="submit"]').click()
    await expect(page.getByText('Organisation created').first()).toBeVisible()
    await expect(page.getByTestId('organisations')).toContainText('Demo Second Desk')

    await open(page, '/admin/desks')
    await expect(page.locator('li[data-desk="Demo Second Desk"]')).toBeVisible()
    const desk = page.locator('li[data-desk="Demo Compliance Desk"]')
    await desk.getByTestId('desk-add-officer').locator('summary').click()
    const add = desk.getByTestId('desk-add-officer-form')
    await add.getByLabel('Full name').fill('Demo Desk Officer Saeed')
    await add.getByLabel('Email').fill('saeed@desk.demo')
    await add.getByRole('radio', { name: /Deputy officer/ }).click()
    await desk.getByTestId('desk-add-officer').locator('button[type="submit"]').click()
    await expect(page.getByText('Desk officer added').first()).toBeVisible()
    await expect(desk.getByTestId('desk-officers')).toContainText('Demo Desk Officer Saeed')

    await desk.getByTestId('desk-assign').locator('summary').click()
    const assign = desk.getByTestId('desk-assign-form')
    /*
     * Copy pass (11 December 2026): the plan's managed service flag is read here. Demo Realty chose the self-serve
     * plan at setup, Demo Estates the managed service plan (seed); the form warns about the first and blocks neither.
     */
    await expect(assign.getByTestId('desk-self-serve-warning')).toContainText('Demo Realty is on a self-serve plan')
    await expect(assign.getByTestId('desk-self-serve-warning')).not.toContainText('Demo Estates')
    await expect(page.getByTestId('desk-clients').locator('li[data-client="Demo Realty"]')).toHaveAttribute('data-plan', 'self_serve')
    await expect(page.getByTestId('desk-clients').locator('li[data-client="Demo Realty"]')).toContainText('Self-serve plan')
    await expect(page.getByTestId('desk-clients').locator('li[data-client="Demo Estates"]')).toContainText('Managed service plan')
    await assign.getByRole('combobox', { name: 'Client' }).click()
    await page.getByRole('option', { name: 'Demo Realty (self-serve plan)' }).click()
    await assign.getByRole('combobox', { name: 'Desk officer' }).click()
    await page.getByRole('option', { name: /Demo Desk Officer Saeed/ }).click()
    /* A deputy cannot be named: refused in plain words. */
    await assign.getByLabel('Reason').fill('Demo reason: cover for the client while the team grows.')
    await desk.getByTestId('desk-assign').locator('button[type="submit"]').click()
    await expect(desk.getByTestId('desk-assign').getByTestId('form-error')).toBeVisible()
    await assign.getByRole('radio', { name: /Assisting/ }).click()
    await desk.getByTestId('desk-assign').locator('button[type="submit"]').click()
    await expect(page.getByText('Assignment recorded').first()).toBeVisible()
    await expect(desk.locator('li[data-client="Demo Realty"][data-assignment="assisting"]')).toBeVisible()
    /* Recorded all the same, and marked on the desk's list. */
    await expect(desk.locator('li[data-client="Demo Realty"][data-assignment="assisting"]').getByTestId('desk-assignment-self-serve')).toHaveText('On a self-serve plan when assigned')
    await expect(desk.locator('li[data-client="Demo Estates"]').getByTestId('desk-assignment-self-serve')).toHaveCount(0)

    /* The desk's named officer for Demo Estates sees only her own clients. */
    await signInAs(page, 'managed-officer')
    const clients = page.getByTestId('clients')
    await expect(clients.locator('li[data-client="Demo Estates"]')).toBeVisible()
    await expect(clients.locator('li[data-client="Demo Realty"]')).toHaveCount(0)
    /* The client's agent sees nothing of the desk's assignments. */
    await signInAs(page, 'agent')
    for (const route of ['/app', '/app/settings', '/app/team']) {
      await open(page, route)
      expect(await page.content()).not.toMatch(/Demo Desk Officer Saeed|desk\.assignment/)
    }
  })
})

/* Screenshots ------------------------------------------------------------- */

const SHOTS = process.env['SHOTS'] === '1'
const ROOT = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'workspace-settings')
const MAX_BYTES = 1_500_000

/**
 * The window shot (a full page over 1.5 MB) is framed from the top of the page, or with `anchor` set
 * just under the sticky top bar (screens pass: the red flag picker's window kept the scroll the search
 * field had left, so a line of text sat cut under the bar at 390).
 */
async function frameWindow(page: Page, anchor: Locator | null): Promise<void> {
  if (anchor === null) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  } else {
    await anchor.evaluate((element) => {
      let bar = 0
      for (const node of document.querySelectorAll('body *')) {
        const style = getComputedStyle(node)
        if (style.position !== 'sticky' && style.position !== 'fixed') continue
        const rect = node.getBoundingClientRect()
        if (rect.top <= 1 && rect.width > window.innerWidth * 0.5 && rect.height < 200) bar = Math.max(bar, rect.bottom)
      }
      window.scrollTo({ top: Math.max(0, element.getBoundingClientRect().top + window.scrollY - bar - 16), behavior: 'instant' })
    })
  }
  await page.waitForTimeout(200)
}

/** True when some text line is drawn across the bottom edge of the sticky top bar: a line cut off under it. */
async function lineCutUnderBar(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    let bar = 0
    for (const node of document.querySelectorAll('body *')) {
      const style = getComputedStyle(node)
      if (style.position !== 'sticky' && style.position !== 'fixed') continue
      const rect = node.getBoundingClientRect()
      if (rect.top <= 1 && rect.width > window.innerWidth * 0.5 && rect.height < 200) bar = Math.max(bar, rect.bottom)
    }
    if (bar === 0) return null
    const walker = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT)
    for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
      if ((text.textContent ?? '').trim() === '') continue
      const range = document.createRange()
      range.selectNodeContents(text)
      for (const rect of range.getClientRects()) {
        if (rect.height > 0 && rect.top < bar - 1 && rect.bottom > bar + 1) return (text.textContent ?? '').trim().slice(0, 40)
      }
    }
    return null
  })
}

async function shoot(browser: Browser, persona: PersonaId | null, name: string, go: (page: Page) => Promise<void>, prepare?: (page: Page) => Promise<void>, anchor?: (page: Page) => Locator) {
  fs.mkdirSync(ROOT, { recursive: true })
  for (const width of [390, 1440] as const) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    if (persona !== null) await signInAs(page, persona)
    if (prepare) await prepare(page)
    await go(page)
    await streamed(page)
    const file = path.join(ROOT, `${name}-${String(width)}.png`)
    await page.screenshot({ path: file, fullPage: true })
    /* Brief 6.12 and docs/screens/README.md: under 1.5 MB; a full page that would pass it is the window instead (programme.spec.ts). */
    if (fs.statSync(file).size >= MAX_BYTES) {
      await frameWindow(page, anchor === undefined ? null : anchor(page))
      expect(await lineCutUnderBar(page), `${file}: a line cut off under the top bar`).toBeNull()
      await page.screenshot({ path: file })
    }
    expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
    /* Device scale factor 2 (polish review): the PNG is twice the CSS width. These shots were taken at 1 until then. */
    expect(fs.readFileSync(file).readUInt32BE(16), file).toBe(width * 2)
    await context.close()
  }
}

test.describe('screenshots', () => {
  test.skip(!SHOTS, 'Set SHOTS=1 to take the screenshots')
  test('new screens at 390 and 1440', async ({ browser }) => {
    test.setTimeout(600_000)
    /* The buyer link with a logo: upload one first. */
    const setup = await browser.newContext()
    const owner = await setup.newPage()
    await signInAs(owner, 'owner')
    await open(owner, '/app/settings')
    await shown(owner, 'logo-form').locator('input[type="file"]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: solidPng(320, 96) })
    await shown(owner, 'logo-form').getByRole('button', { name: 'Upload logo' }).click()
    await expect(owner.getByText('Logo saved').first()).toBeVisible()
    await setup.close()
    await shoot(browser, 'agent', 'deals-cards', (page) => open(page, '/app/deals'), async (page) => {
      await page.context().clearCookies({ name: 'il_deals_view' })
      await signInAs(page, 'agent-2')
    })
    await shoot(browser, 'agent', 'deals-table', async (page) => {
      await open(page, '/app/deals')
      if ((await shown(page, 'deals-board').getAttribute('data-view')) !== 'table') {
        await page.getByRole('switch', { name: 'Dense table' }).click()
        await expect(shown(page, 'deals-board')).toHaveAttribute('data-view', 'table')
      }
    })
    await shoot(browser, 'owner', 'settings', (page) => open(page, '/app/settings'))
    await shoot(browser, null, 'buyer-link-logo', (page) => open(page, seedInfo().openLink.url.replace(/^https?:\/\/[^/]+/, '')))
    await shoot(browser, null, 'sign-up', (page) => open(page, '/sign-up'))
    await shoot(browser, 'developer-owner', 'developer-settings', (page) => open(page, '/developer/settings'))
    await shoot(browser, 'platform-admin', 'admin-create-organisation', async (page) => {
      await open(page, '/admin')
      await page.getByTestId('create-organisation').locator('summary').click()
    })
    await shoot(browser, 'platform-admin', 'admin-desks', async (page) => {
      await open(page, '/admin/desks')
      const desk = page.locator('li[data-desk="Demo Compliance Desk"]')
      await desk.getByTestId('desk-assign').locator('summary').click()
    })
    await shoot(browser, 'platform-admin', 'admin-operator', (page) => open(page, '/admin/operator'))
    await shoot(browser, 'csp-officer', 'red-flag-picker', async (page) => {
      await open(page, '/provider/officer')
      await page.locator('#main-content a[href^="/provider/officer/"]').first().click()
      await page.waitForURL(/\/provider\/officer\/[^/]+$/)
      await streamed(page)
      await shown(page, 'record-red-flag').locator('summary').click()
      await shown(page, 'red-flag-form').getByTestId('pick-flagId-search').fill('cash')
    }, undefined, (page) => shown(page, 'record-red-flag'))
  })
})
