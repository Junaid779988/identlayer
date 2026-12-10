/**
 * Layout polish (polish pass, 10 December 2026):
 *
 *   - the inspection history table's period column no longer wraps to five
 *     lines at 390: short dates on one line (formatShortDate), on the console
 *     and on the desk's client console, which share the screen;
 *   - in local mode with the test-only second factor on
 *     (IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1, src/server/auth/local-second-factor.ts),
 *     a signed-in account at aal1 that accepts an invitation to a role that
 *     needs a second factor (brief section 5) lands on /auth/second-factor at
 *     the set-up step, and once the code is entered reaches the organisation
 *     it joined. The supabase-mode branch of the same action
 *     (acceptInvitationAction) is held by its unit test and, since the
 *     screens pass, by e2e/second-factor.spec.ts on Postgres.
 *
 * It runs on its own server:
 *
 *   NEXT_DIST_DIR=.next-polish node_modules/.bin/next build
 *   E2E_PORT=3384 E2E_DATA_NAME=polish-e2e NEXT_DIST_DIR=.next-polish \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1 node_modules/.bin/next start -p 3384' \
 *   node_modules/.bin/playwright test --project=polish
 *
 * With POLISH_SHOTS=1 it saves the tables to docs/screens/<surface> at 390
 * and 1440, device scale factor 2, each under 1.5 MB: a key screen with the
 * history alone as `<name>-detail` (e2e/key-screen.ts).
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { E2E_DATA_DIR } from '../playwright.config'
import { totpCode } from '../src/server/auth/totp'
import { keyScreenWithDetail } from './key-screen'
import { signInAs, streamed } from './helpers'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['POLISH_SHOTS'] === '1'
/* One line of the table's 14px label text is about 20px; two lines would be 40. */
const ONE_LINE = 24
/* common.json notForYou.mfaSetUpAction, the gate's link to the second-factor screens for someone with no authenticator app yet (screens pass; it said "Enter your code" before). */
const MFA_ACTION = 'Set up your authenticator app'

async function context(browser: Browser, width: number) {
  const made = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
  return { made, page: await made.newPage() }
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

/** The page as a key screen with the history in view, and the history alone as `<name>-detail` (e2e/key-screen.ts). */
async function shot(page: Page, surface: string, name: string, width: number): Promise<void> {
  if (!SHOTS) return
  await keyScreenWithDetail(page.locator('#packs'), surface, name, width)
}

/** Exports a pack for the given period from the inspection page in hand, then comes back to it. */
async function exportPack(page: Page, base: string, from: string, to: string): Promise<void> {
  const form = page.getByTestId('inspection-export').filter({ visible: true })
  /* The form is a client component: wait until it answers before typing (inspection.spec.ts). */
  await form.getByRole('radio', { name: 'Selected deals or parties' }).click()
  await form.getByRole('radio', { name: 'All deals' }).click()
  await form.getByLabel('From', { exact: true }).fill(from)
  await form.getByLabel('To', { exact: true }).fill(to)
  await form.getByRole('button', { name: 'Export inspection pack' }).click()
  await page.waitForURL(new RegExp(`${base.replace(/\//g, '\\/')}\\/inspection\\/[^/]+$`))
  await open(page, `${base}/inspection`)
}

/** Turns the dense table on, if it is not, and waits for the page to render it. */
async function dense(page: Page): Promise<void> {
  const toggle = page.getByRole('switch', { name: 'Dense table' })
  if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click()
  await expect(page.getByTestId('inspection-packs-table')).toBeVisible()
}

/** The period cells and the rows of the history table, measured. */
async function measure(page: Page) {
  return page.getByTestId('inspection-packs-table').evaluate((table) => {
    const rows = [...table.querySelectorAll('tbody tr')]
    return rows.map((row) => {
      const first = row.querySelector('td')
      const span = first?.querySelector('span')
      return { text: span?.textContent ?? '', period: span?.getBoundingClientRect().height ?? 0, row: row.getBoundingClientRect().height }
    })
  })
}

async function checkTable(page: Page, surface: string, name: string, width: number): Promise<void> {
  await dense(page)
  const rows = await measure(page)
  baseExpect(rows.length).toBeGreaterThan(0)
  for (const row of rows) {
    baseExpect(row.text).toMatch(/^\d{1,2} [A-Z][a-z]{2,3} \d{4} to \d{1,2} [A-Z][a-z]{2,3} \d{4}$/)
    baseExpect(row.period, `${surface} at ${width}: "${row.text}" is one line`).toBeLessThanOrEqual(ONE_LINE)
    baseExpect(row.row, `${surface} at ${width}: the row stays short`).toBeLessThanOrEqual(64)
  }
  /* The cells no longer wrap, so the table is wider than a phone: it scrolls in its own box, never the page (polish review). */
  const page390 = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }))
  baseExpect(page390.scroll, `${surface} at ${width}: the page does not scroll sideways`).toBeLessThanOrEqual(page390.inner)
  await shot(page, surface, name, width)
}

test.describe.configure({ mode: 'serial' })

test('the inspection history table keeps the period on one line at 390 and 1440, on the console and the desk', async ({ browser }) => {
  const officer = await context(browser, 390)
  await signInAs(officer.page, 'officer')
  await open(officer.page, '/console/inspection')
  await exportPack(officer.page, '/console', '2026-11-01', '2026-12-09')
  for (const width of [390, 1440] as const) {
    await officer.page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
    await checkTable(officer.page, 'console', 'inspection-history-table', width)
  }
  await officer.made.close()

  const desk = await context(browser, 390)
  await signInAs(desk.page, 'managed-officer')
  await desk.page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
  await desk.page.waitForURL('**/desk/console')
  await open(desk.page, '/desk/console/inspection')
  await exportPack(desk.page, '/desk/console', '2026-11-01', '2026-12-09')
  for (const width of [390, 1440] as const) {
    await desk.page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
    await checkTable(desk.page, 'desk', 'desk-inspection-history-table', width)
  }
  await desk.made.close()
})

/** The invitation link in the newest email to `to`, from the run's outbox (team.spec.ts). */
function inviteLink(to: string): string {
  const outbox = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'outbox.json'), 'utf8')) as Array<{ to: string | string[]; text?: string }>
  const mail = outbox.filter((item) => (Array.isArray(item.to) ? item.to : [item.to]).includes(to)).at(-1)
  const found = /\/invite\/([A-Za-z0-9_-]{43})/.exec(mail?.text ?? '')
  if (found === null) throw new Error(`No invitation link was sent to ${to}`)
  return `/invite/${found[1]}`
}

test('an account at aal1 that accepts an invitation to a role needing a second factor sets one up first', async ({ browser }) => {
  const address = 'demo.polish.joiner@example.test'

  /* 1. Demo Realty's owner invites the address as an agent, who needs no second factor. */
  const owner = await context(browser, 1440)
  await signInAs(owner.page, 'owner')
  await open(owner.page, '/app/team')
  const form = owner.page.getByTestId('invite').filter({ visible: true })
  await form.getByLabel('Email address').fill(address)
  await form.getByLabel('Agent', { exact: true }).check()
  await owner.page.getByRole('button', { name: 'Send invitation' }).click()
  await expect(owner.page.getByText('Invitation sent').first()).toBeVisible()
  await owner.made.close()

  /* 2. The person joins from the link. With the switch on, the new session starts at aal1; an agent goes straight in. */
  const guest = await context(browser, 390)
  await open(guest.page, inviteLink(address))
  await guest.page.getByLabel('Your full name').fill('Demo Polish Joiner')
  await guest.page.getByLabel('Work email').fill(address)
  await guest.page.getByRole('button', { name: 'Join the team' }).click()
  await guest.page.waitForURL((url) => url.pathname === '/app')
  await streamed(guest.page)

  /* 3. Demo Developments' owner invites the same address as an admin, a role that needs a second factor (brief section 5). */
  const developer = await context(browser, 1440)
  await signInAs(developer.page, 'developer-owner')
  await open(developer.page, '/developer/settings')
  const invite = developer.page.getByTestId('developer-invite-form').filter({ visible: true })
  await invite.getByRole('radio', { name: /^Admin/ }).click()
  await invite.getByLabel('Their work email').fill(address)
  await developer.page.getByRole('button', { name: 'Send invitation' }).click()
  await expect(developer.page.getByText('Invitation sent').first()).toBeVisible()
  await developer.made.close()

  /* 4. Still at aal1, the person accepts with the account they are signed in to, and lands on the set-up step. */
  await open(guest.page, inviteLink(address))
  await expect(guest.page.getByRole('heading', { name: 'Accept with the account you are signed in to' })).toBeVisible()
  await guest.page.getByTestId('invite-accept-form').getByRole('button', { name: 'Accept invitation' }).click()
  await guest.page.waitForURL('**/auth/second-factor')
  await streamed(guest.page)
  await expect(guest.page.getByTestId('second-factor')).toHaveAttribute('data-step', 'enrol')

  /*
   * Polish review: the redirect is not the only guard. At aal1 the admin's pages stay closed whatever
   * address is typed (SurfaceFrame, mfaSatisfied in src/server/access.ts): the calm gate, which names
   * nothing of the organisation's records and points to the second-factor screens.
   */
  for (const address of ['/developer', '/developer/settings', '/developer/projects']) {
    await open(guest.page, address)
    const gate = guest.page.getByTestId('not-for-you')
    await expect(gate, `${address} at aal1`).toBeVisible()
    await expect(gate.getByRole('link', { name: MFA_ACTION })).toHaveAttribute('href', '/auth/second-factor')
    await expect(gate.getByRole('link', { name: 'Enter your code' })).toHaveCount(0)
    await expect(guest.page.getByTestId('developer-invite-form')).toHaveCount(0)
    await expect(guest.page.getByText('Demo Developments')).toHaveCount(0)
  }
  await open(guest.page, '/auth/second-factor')
  await expect(guest.page.getByTestId('second-factor')).toHaveAttribute('data-step', 'enrol')

  /* 5. With a real code the person reaches the organisation just joined, as its admin. */
  await guest.page.getByTestId('second-factor-start').click()
  const secret = (await guest.page.getByTestId('second-factor-secret').innerText()).trim()
  baseExpect(secret).toMatch(/^[A-Z2-7]{32}$/)
  const at = Date.now()
  const code = totpCode(secret, new Date(at % 30_000 > 25_000 ? at + 5_000 : at))
  const factor = guest.page.getByTestId('second-factor-form')
  await factor.getByLabel('Six digit code').fill(code)
  await factor.getByRole('button', { name: 'Confirm code' }).click()
  await guest.page.waitForURL((url) => url.pathname.startsWith('/developer'))
  await streamed(guest.page)
  await expect(guest.page.locator('#main-content h1')).toBeVisible()
  await guest.made.close()
})
