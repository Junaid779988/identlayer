import { expect, test } from '@playwright/test'
import { PERSONA_HOMES, REPORT_WORDS, seedInfo, signInAs, type PersonaId } from './helpers'

test.describe('signing in', () => {
  for (const persona of Object.keys(PERSONA_HOMES) as PersonaId[]) {
    test(`${persona} lands on ${PERSONA_HOMES[persona]}`, async ({ page }) => {
      await signInAs(page, persona)
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
      await expect(page.getByTestId('not-for-you')).toHaveCount(0)
    })
  }

  test('a signed-out visitor is sent to sign in', async ({ page }) => {
    for (const path of ['/console', '/app', '/developer', '/desk', '/admin', '/app/billing', '/dealer', '/dealer/officer', '/provider', '/provider/officer']) {
      await page.goto(path)
      await expect(page, path).toHaveURL(/\/sign-in$/)
    }
  })

  test('signing out ends the session', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.getByRole('button', { name: 'Sign out' }).first().click()
    await expect(page).toHaveURL(/\/sign-in$/)
    await page.goto('/console')
    await expect(page).toHaveURL(/\/sign-in$/)
  })
})

test.describe('role gates', () => {
  test('an agent who visits the console is turned away calmly', async ({ page }) => {
    await signInAs(page, 'agent')
    const response = await page.goto('/console')
    expect(response?.status()).toBe(200)
    await expect(page.getByTestId('not-for-you')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This area is for compliance officers')
    /* Nothing of the console shows: no rail, no queue, no report wording. */
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    await expect(page.getByTestId('queue')).toHaveCount(0)
    expect(await page.locator('body').innerText()).not.toMatch(/\b(REAR|STR|PNMR|goAML)\b|Deadline|queue/i)
    await page.getByRole('link', { name: 'Go to my home' }).click()
    await expect(page).toHaveURL(/\/app$/)
  })

  test('the same holds for deep console pages and for the other surfaces', async ({ page }) => {
    await signInAs(page, 'agent')
    for (const [path, heading] of [
      ['/console/reports', 'This area is for compliance officers'],
      ['/developer', 'This area is for developer teams'],
      ['/desk', 'This area is for our managed compliance officers'],
      ['/admin', 'This area is for the identlayer platform team'],
      ['/app/billing', 'This area is for the brokerage owner'],
    ] as const) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(heading)
    }
  })

  test('a developer cannot open a brokerage workspace', async ({ page }) => {
    await signInAs(page, 'developer-owner')
    await page.goto('/app')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This area is for brokerage teams')
  })
})

test.describe('what each surface shows', () => {
  test('the officer sees the queue, most urgent first, with "Deadline not confirmed" where no source gives a date', async ({ page }) => {
    await signInAs(page, 'officer')
    const rows = page.getByTestId('queue').locator('li')
    await expect(rows.first()).toContainText('File without delay')
    await expect(page.getByTestId('queue')).toContainText('Creek Vista, unit 702')
    await expect(page.getByTestId('queue')).toContainText('Marina Gate 2, unit 1804')
    const creek = rows.filter({ hasText: 'Creek Vista, unit 702' }).filter({ hasText: 'REAR' })
    await expect(creek).toContainText('REAR draft to review')
    await expect(creek).toContainText('Deadline not confirmed')
    /* The rail carries the sections of brief 7.6. */
    for (const name of ['Match review', 'Decisions', 'Reports', 'Inspection pack', 'Audit log']) {
      await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })).toBeVisible()
    }
  })

  test('the agent sees their deals and nothing about reports', async ({ page }) => {
    await signInAs(page, 'agent')
    const deals = page.getByTestId('deals')
    await expect(deals).toContainText('Creek Vista, unit 702')
    await expect(deals.locator('li').filter({ hasText: 'Creek Vista, unit 702' })).toContainText('With compliance')
    expect(await page.locator('body').innerText()).not.toMatch(REPORT_WORDS)
    expect(await page.content()).not.toMatch(/\b(REAR|PNMR|goAML)\b/)
    await expect(page.getByRole('link', { name: 'Compliance console' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Billing' })).toHaveCount(0)
  })

  test('the owner sees billing with no invented price', async ({ page }) => {
    await signInAs(page, 'owner')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Billing' }).click()
    await expect(page).toHaveURL(/\/app\/billing$/)
    await expect(page.locator('[data-price="not-set"]')).toHaveCount(3)
    await expect(page.locator('[data-price="set"]')).toHaveCount(0)
    await expect(page.getByTestId('plans')).toContainText('Price not set')
  })

  test('the developer sees the two shared buyer files', async ({ page }) => {
    await signInAs(page, 'developer-owner')
    await expect(page.getByTestId('buyer-files').locator('> li')).toHaveCount(2)
    await expect(page.getByTestId('buyer-files')).toContainText('From Demo Realty')
    expect(await page.locator('body').innerText()).not.toMatch(REPORT_WORDS)
  })

  test('the managed officer sees their client, and the platform admin sees organisations', async ({ page }) => {
    await signInAs(page, 'managed-officer')
    await expect(page.getByTestId('clients')).toContainText('Demo Estates')
    await signInAs(page, 'platform-admin')
    /* The seven customer organisations (the dealer and the two engagement firms since M12 and M13); the platform's own is not listed as a customer. */
    await expect(page.getByTestId('organisations').locator('> li')).toHaveCount(7)
    for (const name of ['Demo Realty', 'Demo Estates', 'Demo Developments', 'Demo Compliance Desk', 'Demo Gold and Gems', 'Demo Corporate Services', 'Demo Audit and Accounting']) {
      await expect(page.getByTestId('organisations')).toContainText(name)
    }
    await expect(page.getByTestId('organisations')).not.toContainText('Demo Platform')
  })

  test('every rail item is built, and an unknown page or record is a 404', async ({ page }) => {
    await signInAs(page, 'officer')
    /* Risk assessment was the last rail item not built (M8 built it). No rail item leads to the "not built yet" page now. */
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Risk assessment' }).click()
    await expect(page).toHaveURL(/\/console\/risk$/)
    await expect(page.locator('#main-content h1')).toBeVisible()
    await expect(page.getByTestId('planned-page')).toHaveCount(0)
    const missing = await page.goto('/console/no-such-page')
    expect(missing?.status()).toBe(404)
    await expect(page.getByTestId('not-found')).toBeVisible()
    /* A record page with an id that does not exist answers 404 too, before any loading state is sent. */
    for (const path of ['/console/parties/nope', '/console/decisions/nope', '/console/reports/nope', '/console/matches/nope/nope', '/console/inspection/nope', '/console/policies/nope', '/console/risk/versions/99', '/console/training/nope']) {
      const response = await page.goto(path)
      expect(response?.status(), path).toBe(404)
      await expect(page.getByTestId('not-found'), path).toBeVisible()
    }
  })

  test('the command palette opens with Ctrl+K and goes to a page', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.keyboard.press('Control+k')
    await page.getByPlaceholder('Search pages and actions').fill('audit')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/console\/audit$/)
  })
})

test.describe('public pages', () => {
  test('the site is English, left to right, with no second language', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
    /* The home page since the site rebuild (docs/site/v2/DIRECTION.md): one sale, unit 1804. e2e/site.spec.ts covers the site in full. */
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Who paid for unit 1804?')
    /* Only real estate is open; the other three sectors are listed as coming next. */
    await page.goto('/coming-next')
    for (const name of ['Dealers in precious metals and stones', 'Corporate service providers', 'Auditors and accountants']) await expect(page.locator('main')).toContainText(name)
    /* No invented price. */
    await page.goto('/pricing')
    await expect(page.locator('main')).toContainText('Prices are not set yet.')
    /* The plans name no amount (AED 55,000 appears on the page only as the cited cash threshold, in a footnote). */
    const plans = page.locator('main li.ed-pr-plan')
    await expect(plans).not.toHaveCount(0)
    for (const plan of await plans.all()) expect(await plan.innerText()).not.toMatch(/AED|\d/)
    const arabic = await page.goto('/ar')
    expect(arabic?.status()).toBe(404)
  })

  test('/design still renders', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const response = await page.goto('/design')
    expect(response?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1, name: 'Design system' })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('a buyer link opens for its token and for nothing else', async ({ page }) => {
    const { openLink } = seedInfo()
    await page.goto(`/l/${openLink.token}`)
    await expect(page.getByTestId('link-open')).toContainText('Hello Demo Buyer Lin')
    await expect(page.getByTestId('link-open')).toContainText('Demo Realty asks you to complete a few steps')
    expect(await page.locator('body').innerText()).not.toMatch(REPORT_WORDS)
    await page.goto(`/l/${openLink.token}x`)
    await expect(page.getByTestId('link-unavailable')).toContainText('This link is not available')
  })

  test('status and the local outbox render', async ({ page }) => {
    await page.goto('/status')
    await expect(page.getByTestId('status-rows')).toContainText('Every event chain verifies')
    await expect(page.getByTestId('status-rows')).toContainText('Simulated check')
    await page.goto('/dev/outbox')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Email outbox')
  })

  test('the Sumsub webhook refuses unsigned calls without a 401, 403 or 404 of its own making', async ({ request }) => {
    const response = await request.post('/api/webhooks/sumsub', { data: { type: 'applicantReviewed' } })
    /* No secret is set in this run, so the route is not configured. */
    expect(response.status()).toBe(503)
  })
})
