/**
 * Engagement workspaces for corporate service providers and for accountants
 * and auditors (M13), through the running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3117 E2E_DATA_NAME=csp-auditors-e2e NEXT_DIST_DIR=.next-csp-auditors \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3117' \
 *   node_modules/.bin/playwright test --project=csp-auditors
 *
 * Acceptance (M13), for each sector's demo organisation:
 *  - a staff member opens an engagement for a covered service and checks the client;
 *  - the named officer records a red flag on it, which stays officer-only;
 *  - the staff member cannot detect it: their pages read exactly as before,
 *    the page's HTML carries nothing of it, and the officer's pages are closed to them.
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { firstFocusInContentHasRing, holdsDesktopLayout, streamed } from './helpers'

const REPORT_WORDS = /\b(REAR|STR|SAR|PNMR|CNMR|goAML)\b|suspici|red flag/i

const SECTORS = [
  { key: 'csp', staff: 'csp-staff', officer: 'csp-officer', service: 'Trustee', clientKind: 'Trust or similar arrangement', client: 'Demo Family Trust E2E' },
  { key: 'auditors', staff: 'auditors-staff', officer: 'auditors-officer', service: 'Managing client funds', clientKind: 'Person', client: 'Demo Client Layla E2E' },
] as const

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

async function signIn(browser: Browser, persona: string, home: string): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto('/sign-in')
  await streamed(page)
  await page.locator(`button[data-persona="${persona}"]`).click()
  await page.waitForURL((url) => url.pathname === home, { timeout: 120_000 })
  await expect(page.locator('#main-content h1')).toBeVisible({ timeout: 60_000 })
  return page
}

/* Next keeps the page met before hidden in the document; only the shown one counts. */
function shown(page: Page, id: string): Locator {
  return page.getByTestId(id).filter({ visible: true })
}

async function mainText(page: Page): Promise<string> {
  return (await page.locator('#main-content').innerText()).replace(/\s+/g, ' ').trim()
}

for (const sector of SECTORS) {
  test.describe(`${sector.key} engagement`, () => {
    const state: { url: string; before: string; listBefore: string; note: string; flagText: string } = { url: '', before: '', listBefore: '', note: `Demo note from the officer, ${sector.key} E2E`, flagText: '' }

    test('staff open an engagement for a covered service and check the client', async ({ browser }) => {
      const page = await signIn(browser, sector.staff, '/provider')
      await expect(shown(page, 'engagements')).toBeVisible()
      await shown(page, 'open-engagement').click()
      await page.waitForURL('**/provider/engagements/new')
      const form = shown(page, 'open-engagement-form')
      await form.getByRole('radiogroup', { name: /Covered service/ }).getByRole('radio', { name: new RegExp(`^${sector.service} `) }).click()
      await form.getByLabel(/Name of the engagement/).fill(`Demo engagement ${sector.key} E2E`)
      await form.getByRole('radiogroup', { name: /Client type/ }).getByRole('radio', { name: sector.clientKind, exact: true }).click()
      await form.getByLabel(/Client name/).fill(sector.client)
      await page.getByRole('button', { name: 'Open engagement', exact: true }).click()
      await page.waitForURL(/\/provider\/engagements\/(?!new)[^/]+$/, { timeout: 60_000 })
      state.url = new URL(page.url()).pathname

      await expect(page.locator('#main-content h1')).toHaveText(`Demo engagement ${sector.key} E2E`)
      await expect(shown(page, 'client')).toContainText(sector.client)
      await expect(shown(page, 'client').getByTestId('identity-not_started')).toBeVisible()
      await shown(page, 'client').getByRole('button', { name: 'Run checks' }).click()
      await expect(shown(page, 'client').getByTestId('identity-passed')).toBeVisible({ timeout: 30_000 })
      await expect(shown(page, 'client').getByTestId('screened-yes')).toBeVisible()
      await page.reload()
      await streamed(page)
      await expect(shown(page, 'client').getByTestId('identity-passed')).toBeVisible()
      state.before = await mainText(page)
      expect(state.before).toContain('With compliance')
      expect(state.before).not.toMatch(REPORT_WORDS)

      await page.goto('/provider')
      await streamed(page)
      await expect(shown(page, 'engagement-list')).toContainText(`Demo engagement ${sector.key} E2E`)
      state.listBefore = await mainText(page)
      await page.context().close()
    })

    test('the named officer records a red flag on it', async ({ browser }) => {
      const page = await signIn(browser, sector.officer, '/provider/officer')
      await shown(page, 'officer-engagement-list').getByRole('link', { name: new RegExp(`Demo engagement ${sector.key} E2E`) }).click()
      await page.waitForURL(/\/provider\/officer\/[^/]+$/)
      await expect(shown(page, 'red-flags-empty')).toBeVisible()
      await expect(shown(page, 'reporting')).toBeVisible()
      /* The suspicion report's deadline is the pack's, cited where the pack states it. */
      const str = shown(page, 'reporting').locator('[data-route="STR"]')
      await expect(str).toContainText('Without delay')
      await expect(str.locator('[data-source="FL-044"]').first()).toBeVisible()
      await shown(page, 'record-red-flag').locator('summary').click()
      const form = shown(page, 'red-flag-form')
      /* The picker searches: every word typed must match, the count says how many show, and no match says so. */
      const picker = form.getByTestId('pick-flagId')
      const all = picker.getByRole('radio')
      const total = await all.count()
      expect(total).toBeGreaterThan(5)
      const firstId = (await all.first().getAttribute('id')) ?? ''
      const firstLabel = ((await picker.locator(`label[for="${firstId}"]`).evaluate((node) => node.firstChild?.textContent ?? '')) ?? '').trim()
      const word = firstLabel.split(/\s+/).find((item) => item.length > 6) ?? firstLabel.split(/\s+/)[0] ?? ''
      await picker.getByTestId('pick-flagId-search').fill(word)
      await expect(picker.getByTestId('pick-flagId-count')).not.toHaveText(`Showing ${String(total)} of ${String(total)}`)
      await expect(picker.getByRole('radio').first()).toBeVisible()
      await picker.getByTestId('pick-flagId-search').fill('zzqx nothing matches this')
      await expect(picker.getByTestId('pick-flagId-none')).toBeVisible()
      await picker.getByTestId('pick-flagId-search').fill(word)
      const option = picker.getByRole('radio').first()
      const optionId = (await option.getAttribute('id')) ?? ''
      state.flagText = ((await picker.locator(`label[for="${optionId}"]`).evaluate((node) => node.firstChild?.textContent ?? '')) ?? '').trim()
      expect(state.flagText.length).toBeGreaterThan(10)
      await option.click()
      await form.getByLabel(/What you saw/).fill(state.note)
      await page.getByRole('button', { name: 'Record red flag', exact: true }).last().click()
      await expect(shown(page, 'red-flags-recorded')).toContainText(state.note, { timeout: 30_000 })
      await expect(shown(page, 'red-flags-recorded')).toContainText(state.flagText)
      await page.context().close()
    })

    test('staff cannot detect it', async ({ browser }) => {
      const page = await signIn(browser, sector.staff, '/provider')
      expect(await mainText(page)).toBe(state.listBefore)

      const response = await page.goto(state.url)
      await streamed(page)
      await expect(shown(page, 'client').getByTestId('identity-passed')).toBeVisible()
      expect(await mainText(page)).toBe(state.before)
      const html = (await response?.text()) ?? ''
      expect(html).not.toContain(state.note)
      expect(html).not.toContain(state.flagText)
      expect(html).not.toMatch(/csp\.flag|aud\.flag|engagement\.red_flag/)
      expect(await page.content()).not.toContain(state.note)

      /* The officer's pages are closed to staff, with nothing of what is on them. */
      const id = state.url.split('/').pop() ?? ''
      for (const path of ['/provider/officer', `/provider/officer/${id}`]) {
        const officer = await page.goto(path)
        await streamed(page)
        await expect(shown(page, 'not-for-you')).toBeVisible()
        const body = (await officer?.text()) ?? ''
        expect(body).not.toContain(state.note)
        expect(body).not.toContain(state.flagText)
        expect(body).not.toMatch(/Record red flag|red-flags-recorded/)
      }
      await page.context().close()
    })
  })
}

test('a real estate brokerage does not get the engagement workspace', async ({ browser }) => {
  const page = await signIn(browser, 'agent', '/app')
  await page.goto('/provider')
  await streamed(page)
  await expect(shown(page, 'engagement-closed')).toBeVisible()
  /* Nothing of the engagement rail, and the way back to their own workspace. */
  await expect(page.getByRole('link', { name: 'Open engagement' })).toHaveCount(0)
  await shown(page, 'engagement-closed').getByRole('link', { name: 'Go to your workspace' }).click()
  await page.waitForURL((url) => url.pathname === '/app')
  await page.context().close()
})

test('the engagement pages fit a 390px screen without sideways scrolling', async ({ browser }) => {
  for (const [persona, home, list] of [
    ['csp-staff', '/provider', 'engagement-row'],
    ['auditors-officer', '/provider/officer', 'officer-engagement-row'],
  ] as const) {
    const page = await signIn(browser, persona, home)
    await page.setViewportSize({ width: 390, height: 844 })
    for (const open of [false, true]) {
      if (open) await shown(page, list).first().click()
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${persona} ${page.url()}`).toBeLessThanOrEqual(0)
    }
    await page.context().close()
  }
})

test('a row shows one status: its dot is the same status as its pill, for staff and the officer', async ({ browser }) => {
  const DOT = { progress: 'bg-cobalt-500', cleared: 'bg-cleared-500', declined: 'bg-declined-500', hold: 'bg-hold-500' } as const
  for (const [persona, home, row] of [
    ['csp-staff', '/provider', 'engagement-row'],
    ['auditors-staff', '/provider', 'engagement-row'],
    ['csp-officer', '/provider/officer', 'officer-engagement-row'],
    ['auditors-officer', '/provider/officer', 'officer-engagement-row'],
  ] as const) {
    const page = await signIn(browser, persona, home)
    const rows = await shown(page, row).evaluateAll((links) =>
      links.map((link) => ({
        pill: [...link.querySelectorAll('[data-status]')].pop()?.getAttribute('data-status') ?? '',
        dot: (link.nextElementSibling?.className ?? '').toString(),
      })),
    )
    expect(rows.length, `${persona} has engagements`).toBeGreaterThan(0)
    for (const row of rows) expect(row.dot, `${persona}: a "${row.pill}" pill on a row`).toContain(DOT[row.pill as keyof typeof DOT])
    await page.context().close()
  }
})

test('the engagement pages hold the desktop layout at 1440px, with a focus ring from the keyboard', async ({ browser }) => {
  for (const [persona, home, list] of [
    ['csp-staff', '/provider', 'engagement-row'],
    ['csp-officer', '/provider/officer', 'officer-engagement-row'],
    ['auditors-staff', '/provider', 'engagement-row'],
    ['auditors-officer', '/provider/officer', 'officer-engagement-row'],
  ] as const) {
    const page = await signIn(browser, persona, home)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.waitForLoadState('networkidle')
    await holdsDesktopLayout(page, `${persona} ${home}`)
    await firstFocusInContentHasRing(page, `${persona} ${home}`)
    await shown(page, list).first().click()
    await page.waitForURL((url) => url.pathname !== home)
    await expect(page.locator('#main-content h1').filter({ visible: true })).toBeVisible()
    await page.waitForLoadState('networkidle')
    await holdsDesktopLayout(page, `${persona} ${page.url()}`)
    if (persona.endsWith('staff')) {
      await page.goto('/provider/engagements/new')
      await streamed(page)
      await page.waitForLoadState('networkidle')
      await holdsDesktopLayout(page, `${persona} /provider/engagements/new`)
    }
    await page.context().close()
  }
})
