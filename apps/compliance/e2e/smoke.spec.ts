import { expect, test } from '@playwright/test'
import { PERSONA_HOMES, REPORT_WORDS, seedInfo, signInAs, type PersonaId, streamed } from './helpers'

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
      await streamed(page)
      await expect(page, path).toHaveURL(/\/sign-in$/)
    }
  })

  test('signing out ends the session', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.getByRole('button', { name: 'Sign out' }).first().click()
    await expect(page).toHaveURL(/\/sign-in$/)
    await page.goto('/console')
    await streamed(page)
    await expect(page).toHaveURL(/\/sign-in$/)
  })
})

test.describe('role gates', () => {
  test('an agent who visits the console is turned away calmly', async ({ page }) => {
    await signInAs(page, 'agent')
    const response = await page.goto('/console')
    await streamed(page)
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
      await streamed(page)
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(heading)
    }
  })

  test('"go home" from a surface that is not theirs leads each sector persona to their own workspace', async ({ page }) => {
    for (const persona of ['dealer-sales', 'dealer-officer', 'csp-staff', 'csp-officer', 'auditors-staff', 'auditors-officer'] as const) {
      await signInAs(page, persona)
      await page.goto('/desk')
      await streamed(page)
      await expect(page.getByTestId('not-for-you'), persona).toBeVisible()
      await page.getByRole('link', { name: 'Go to my home' }).click()
      await page.waitForURL((url) => url.pathname === PERSONA_HOMES[persona])
      await expect(page.locator('#main-content h1'), persona).toBeVisible()
      await expect(page.getByTestId('not-for-you'), persona).toHaveCount(0)
    }
  })

  test('a developer cannot open a brokerage workspace', async ({ page }) => {
    await signInAs(page, 'developer-owner')
    await page.goto('/app')
    await streamed(page)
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
    await streamed(page)
    expect(missing?.status()).toBe(404)
    await expect(page.getByTestId('not-found')).toBeVisible()
    /* A record page with an id that does not exist answers 404 too, before any loading state is sent. */
    for (const path of ['/console/parties/nope', '/console/decisions/nope', '/console/reports/nope', '/console/matches/nope/nope', '/console/inspection/nope', '/console/policies/nope', '/console/risk/versions/99', '/console/training/nope']) {
      const response = await page.goto(path)
      await streamed(page)
      expect(response?.status(), path).toBe(404)
      await expect(page.getByTestId('not-found'), path).toBeVisible()
    }
  })

  test('a record page on the workspace, developer and dealer surfaces answers 404 for an unknown id or one the viewer may not see', async ({ page }) => {
    const { deals } = seedInfo()
    /* The 404 keeps each surface's rail, so the page around it differs by person; what is in the page's main area must not. */
    const missing = async (path: string) => {
      const response = await page.goto(path)
      await streamed(page)
      expect(response?.status(), path).toBe(404)
      await expect(page.getByTestId('not-found'), path).toBeVisible()
      return page.locator('#main-content').innerText()
    }
    await signInAs(page, 'agent-2')
    /* Another agent's deal and another brokerage's deal read exactly like one that does not exist. */
    const unknown = await missing('/app/deals/DEMO-nope')
    for (const id of [deals['creekVista'], deals['estates']]) {
      expect(await missing(`/app/deals/${id}`)).toBe(unknown)
    }
    expect(await missing('/app/parties/DEMO-nope')).toBe(unknown)
    /* Parties: one on another agent's deal, one in another brokerage, a dealer's gold supplier. */
    const more = seedInfo() as unknown as { parties: Record<string, string>; dealer: Record<string, string>; engagements: { csp: { engagementId: string; clientPartyId: string } } }
    for (const id of [more.parties['creekVistaBuyer'], more.parties['highRiskBuyer'], more.dealer['supplier']]) expect(await missing(`/app/parties/${id}`)).toBe(unknown)
    for (const id of [more.dealer['saleCash'], more.engagements.csp.engagementId]) expect(await missing(`/app/deals/${id}`)).toBe(unknown)
    await signInAs(page, 'developer-owner')
    expect(await missing('/developer/files/DEMO-nope')).toBe(unknown)
    await signInAs(page, 'dealer-sales')
    for (const path of ['/dealer/sales/DEMO-nope', `/dealer/sales/${deals['marinaGate']}`, '/dealer/customers/DEMO-nope']) expect(await missing(path)).toBe(unknown)
    /* A gold supplier is not a customer, and a brokerage's buyer is not this dealer's. */
    for (const path of [`/dealer/customers/${more.dealer['supplier']}`, `/dealer/customers/${more.parties['creekVistaBuyer']}`, `/dealer/sales/${more.engagements.csp.engagementId}`]) expect(await missing(path)).toBe(unknown)
    await signInAs(page, 'dealer-officer')
    for (const path of ['/dealer/officer/sales/DEMO-nope', `/dealer/officer/sales/${deals['marinaGate']}`, '/dealer/officer/customers/DEMO-nope', '/dealer/officer/suppliers/DEMO-nope']) {
      expect(await missing(path)).toBe(unknown)
    }
    /* A supplier opened as a customer, another organisation's party opened as a supplier. */
    for (const path of [`/dealer/officer/customers/${more.dealer['supplier']}`, `/dealer/officer/suppliers/${more.parties['creekVistaBuyer']}`, `/dealer/officer/suppliers/${more.engagements.csp.clientPartyId}`]) {
      expect(await missing(path)).toBe(unknown)
    }
    await signInAs(page, 'csp-staff')
    expect(await missing(`/provider/engagements/${more.dealer['saleCash']}`)).toBe(unknown)
  })

  test('a record address that is not even well formed is the same 404, not an error page', async ({ page }) => {
    /* "%25" arrives as "%", a broken percent escape: decoding it again throws. It must read like any other unknown id. */
    const BAD = '%25'
    const missing = async (path: string) => {
      const response = await page.goto(path)
      await streamed(page)
      expect(response?.status(), path).toBe(404)
      await expect(page.getByTestId('not-found'), path).toBeVisible()
      return page.locator('#main-content').innerText()
    }
    await signInAs(page, 'agent')
    const unknown = await missing('/app/deals/DEMO-nope')
    for (const path of [`/app/deals/${BAD}`, `/app/parties/${BAD}`]) expect(await missing(path)).toBe(unknown)
    expect((await page.request.get(`/app/files/${BAD}/pdf`)).status()).toBe(404)
    await signInAs(page, 'developer-owner')
    expect(await missing(`/developer/files/${BAD}`)).toBe(unknown)
    expect((await page.request.get(`/developer/files/${BAD}/pdf`)).status()).toBe(404)
    await signInAs(page, 'dealer-sales')
    for (const path of [`/dealer/sales/${BAD}`, `/dealer/customers/${BAD}`]) expect(await missing(path)).toBe(unknown)
    await signInAs(page, 'dealer-officer')
    for (const path of [`/dealer/officer/sales/${BAD}`, `/dealer/officer/customers/${BAD}`, `/dealer/officer/suppliers/${BAD}`]) expect(await missing(path)).toBe(unknown)
    await signInAs(page, 'officer')
    for (const path of [`/console/parties/${BAD}`, `/console/decisions/${BAD}`, `/console/reports/${BAD}`, `/console/inspection/${BAD}`, `/console/matches/${BAD}/${BAD}`]) await missing(path)
    expect((await page.request.get(`/console/inspection/${BAD}/pdf`)).status()).toBe(404)
    await signInAs(page, 'managed-officer')
    await missing(`/desk/clients/${BAD}`)
    await signInAs(page, 'platform-admin')
    await missing(`/admin/organisations/${BAD}`)
  })

  test('a signed-in 404 keeps the frame and leads to the person\'s own home', async ({ page }) => {
    const cases: [PersonaId, string][] = [
      ['officer', '/console/parties/nope'],
      ['agent', '/app/deals/DEMO-nope'],
      ['developer-owner', '/developer/files/DEMO-nope'],
      ['dealer-sales', '/dealer/sales/DEMO-nope'],
      ['dealer-officer', '/dealer/officer/suppliers/DEMO-nope'],
      ['csp-staff', '/provider/engagements/DEMO-nope'],
      ['managed-officer', '/desk/clients/nope'],
      ['platform-admin', '/admin/organisations/nope'],
    ]
    for (const [persona, path] of cases) {
      await signInAs(page, persona)
      const response = await page.goto(path)
      await streamed(page)
      expect(response?.status(), path).toBe(404)
      await expect(page.getByTestId('not-found'), path).toBeVisible()
      /* Inside the surface: the rail is there, and the one action is the person's own home. */
      await expect(page.getByRole('navigation', { name: 'Main' }), path).toBeVisible()
      await expect(page.getByTestId('not-found-home'), path).toHaveText('Go to my home')
      await expect(page.getByTestId('not-found-home'), path).toHaveAttribute('href', PERSONA_HOMES[persona])
      await expect(page.locator('h1'), path).toHaveCount(1)
    }
  })

  test('an unknown address inside a surface is framed; outside every surface it is the calm site 404', async ({ page }) => {
    /* Outside every surface: the marketing site's own 404, calm, signed in or not. Signed out it leads to the site's home page; signed in, to the person's own home. */
    for (const signedIn of [false, true]) {
      if (signedIn) await signInAs(page, 'dealer-sales')
      for (const path of ['/no-such-page', '/no/such/page']) {
        const response = await page.goto(path)
        await streamed(page)
        expect(response?.status(), path).toBe(404)
        await expect(page.getByTestId('not-found'), path).toBeVisible()
        await expect(page.getByRole('navigation', { name: 'Main' }), path).toHaveCount(0)
        if (signedIn) {
          await expect(page.getByTestId('not-found-home'), path).toHaveText('Go to my home')
          await expect(page.getByTestId('not-found-home'), path).toHaveAttribute('href', PERSONA_HOMES['dealer-sales'])
        } else {
          await expect(page.getByTestId('not-found-home'), path).toHaveCount(0)
          await expect(page.locator('#main').getByRole('link', { name: 'Go to the home page' }), path).toHaveAttribute('href', '/')
        }
      }
    }
    await page.getByTestId('not-found-home').click()
    await expect(page).toHaveURL(/\/dealer$/)
    /* The rest of the site stays static: a marketing page sent to a signed-in person holds no "Go to my home". */
    await page.goto('/about')
    await streamed(page)
    await expect(page.getByTestId('not-found-home')).toHaveCount(0)
    /* Inside a surface, for the person it is for: the rail stays and the way out is their own home. */
    const cases: [PersonaId, string][] = [
      ['dealer-sales', '/dealer/no-such-page'],
      ['dealer-officer', '/dealer/officer/no-such-page'],
      ['csp-staff', '/provider/no-such-page'],
      ['csp-officer', '/provider/officer/a/b'],
      ['auditors-officer', '/provider/officer/DEMO-nope/no/such/page'],
      ['agent', '/app/no/such/page'],
      ['officer', '/console/no-such-page'],
      ['developer-owner', '/developer/no-such-page'],
      ['managed-officer', '/desk/no-such-page'],
      ['platform-admin', '/admin/no-such-page'],
    ]
    for (const [persona, path] of cases) {
      await signInAs(page, persona)
      const response = await page.goto(path)
      await streamed(page)
      expect(response?.status(), path).toBe(404)
      await expect(page.getByRole('navigation', { name: 'Main' }), path).toBeVisible()
      await expect(page.getByTestId('not-found-home'), path).toHaveAttribute('href', PERSONA_HOMES[persona])
    }
    await page.getByTestId('not-found-home').click()
    await expect(page).toHaveURL(/\/admin$/)
    /* A deeper address under the officer's workspace is the officer layout's own: staff get its calm "This area is for" page, not the staff workspace's 404. */
    await signInAs(page, 'csp-staff')
    await page.goto('/provider/officer/a/b')
    await streamed(page)
    await expect(page.getByTestId('not-for-you')).toBeVisible()
    await expect(page.getByTestId('not-found')).toHaveCount(0)
    /* Someone the surface is not for still gets the calm "This area is for" page, not a 404 that would say more. */
    await signInAs(page, 'agent')
    await page.goto('/console/no-such-page')
    await streamed(page)
    await expect(page.getByTestId('not-for-you')).toBeVisible()
    await expect(page.getByTestId('not-found')).toHaveCount(0)
    /* And a signed-out visitor is sent to sign in, as on every other address of a surface. */
    await page.context().clearCookies()
    await page.goto('/console/no-such-page')
    await streamed(page)
    await expect(page).toHaveURL(/\/sign-in$/)
  })

  test('an address Next cannot decode gets our own calm page with status 400, not a 500', async ({ page }) => {
    const BROKEN = '%E0%A4%A'
    for (const path of [`/${BROKEN}`, `/app/deals/${BROKEN}`, `/console/parties/${BROKEN}`, '/%']) {
      const response = await page.goto(path)
      await streamed(page)
      expect(response?.status(), path).toBe(400)
      await expect(page.getByTestId('bad-address'), path).toBeVisible()
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveText('We cannot read that address')
      await expect(page.getByTestId('error-page'), path).toHaveCount(0)
    }
    /* A well formed escape is untouched: it is an ordinary 404. */
    expect((await page.goto('/no%20such%20page'))?.status()).toBe(404)
    await expect(page.getByTestId('not-found')).toBeVisible()
    await signInAs(page, 'agent')
    expect((await page.goto(`/app/deals/${BROKEN}`))?.status()).toBe(400)
    await expect(page.getByTestId('not-found-frame')).toBeVisible()
    await expect(page.getByTestId('not-found-home')).toHaveAttribute('href', '/app')
    /* Route handlers are covered by the same rule. */
    expect((await page.request.get(`/app/files/${BROKEN}/pdf`)).status()).toBe(400)
    /* The public API answers in its own JSON error shape, not with a page. */
    const api = await page.request.get(`/api/v1/deals/${BROKEN}`)
    expect(api.status()).toBe(400)
    expect(api.headers()['content-type']).toMatch(/^application\/json/)
    expect(((await api.json()) as { error: { code: string } }).error.code).toBe('invalid_request')
  })

  test('on a 1440 by 900 screen the rail\'s nav scrolls inside, and search and sign out stay in view', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    for (const persona of ['officer', 'managed-officer'] as const) {
      await signInAs(page, persona)
      const rail = page.locator('aside')
      const search = rail.getByRole('button', { name: 'Search' })
      const signOut = rail.getByRole('button', { name: 'Sign out' })
      for (const control of [search, signOut]) {
        await expect(control, persona).toBeInViewport({ ratio: 1 })
      }
      /* The page itself does not move the rail: the aside is as tall as the window, never taller. */
      const asideHeight = await rail.evaluate((element) => element.getBoundingClientRect().height)
      expect(asideHeight, persona).toBeLessThanOrEqual(900)
      /* The last rail item is reached by scrolling the nav, and the footer is still in view after. */
      const nav = rail.getByRole('navigation', { name: 'Main' })
      const last = nav.getByRole('link').last()
      await last.scrollIntoViewIfNeeded()
      await expect(last, persona).toBeInViewport({ ratio: 1 })
      await expect(search, persona).toBeInViewport({ ratio: 1 })
      await expect(signOut, persona).toBeInViewport({ ratio: 1 })
    }
  })

  test('a record page that exists still renders, under its skeleton boundary, with status 200', async ({ page }) => {
    const { deals } = seedInfo()
    await signInAs(page, 'agent')
    const response = await page.goto(`/app/deals/${deals['creekVista']}`)
    await streamed(page)
    expect(response?.status()).toBe(200)
    await expect(page.getByTestId('deal-page')).toBeVisible()
    await expect(page.getByTestId('record-loading')).toHaveCount(0)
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
    await streamed(page)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
    /* The home page since the site rebuild (docs/site/v2/DIRECTION.md): one sale, unit 1804. e2e/site.spec.ts covers the site in full. */
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Who paid for unit 1804?')
    /* Only real estate is open; the other three sectors are listed as coming next. */
    await page.goto('/coming-next')
    await streamed(page)
    for (const name of ['Dealers in precious metals and stones', 'Corporate service providers', 'Auditors and accountants']) await expect(page.locator('main')).toContainText(name)
    /* No invented price. */
    await page.goto('/pricing')
    await streamed(page)
    await expect(page.locator('main')).toContainText('Prices are not set yet.')
    /* The plans name no amount (AED 55,000 appears on the page only as the cited cash threshold, in a footnote). */
    const plans = page.locator('main li.ed-pr-plan')
    await expect(plans).not.toHaveCount(0)
    for (const plan of await plans.all()) expect(await plan.innerText()).not.toMatch(/AED|\d/)
    const arabic = await page.goto('/ar')
    await streamed(page)
    expect(arabic?.status()).toBe(404)
  })

  test('/design still renders', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const response = await page.goto('/design')
    await streamed(page)
    expect(response?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1, name: 'Design system' })).toBeVisible()
    /* Both densities of the empty state are on show. */
    await expect(page.getByTestId('empty-regular')).toBeVisible()
    await expect(page.getByTestId('empty-compact')).toBeVisible()
    await expect(page.getByTestId('empty-compact')).toContainText('No endpoints yet')
    expect(errors).toEqual([])
  })

  test('a buyer link opens for its token and for nothing else', async ({ page }) => {
    const { openLink } = seedInfo()
    await page.goto(`/l/${openLink.token}`)
    await streamed(page)
    await expect(page.getByTestId('link-open')).toContainText('Hello Demo Buyer Lin')
    await expect(page.getByTestId('link-open')).toContainText('Demo Realty asks you to complete a few steps')
    expect(await page.locator('body').innerText()).not.toMatch(REPORT_WORDS)
    await page.goto(`/l/${openLink.token}x`)
    await streamed(page)
    await expect(page.getByTestId('link-unavailable')).toContainText('This link is not available')
  })

  test('status and the local outbox render', async ({ page }) => {
    await page.goto('/status')
    await streamed(page)
    await expect(page.getByTestId('status-rows')).toContainText('Every event chain verifies')
    await expect(page.getByTestId('status-rows')).toContainText('Simulated check')
    await page.goto('/dev/outbox')
    await streamed(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Email outbox')
  })

  test('the Sumsub webhook refuses unsigned calls without a 401, 403 or 404 of its own making', async ({ request }) => {
    const response = await request.post('/api/webhooks/sumsub', { data: { type: 'applicantReviewed' } })
    /* No secret is set in this run, so the route is not configured. */
    expect(response.status()).toBe(503)
  })
})
