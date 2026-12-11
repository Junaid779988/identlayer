/**
 * Buyer files and the developer portal (M5), through the running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3104 E2E_DATA_NAME=files-e2e NEXT_DIST_DIR=.next-files-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3104' \
 *   node_modules/.bin/playwright test --project=files
 *
 * Acceptance (brief section 18, M5, and the build task):
 *  - the officer issues a buyer file for a cleared buyer and shares it with
 *    Demo Developments, which the buyer agreed to through their link;
 *  - the developer opens it and downloads the PDF, and the officer's access
 *    log shows the read;
 *  - the PDF with one byte changed is refused; the PDF as issued is verified;
 *  - a developer cannot see a file that was not shared with them, nor one
 *    whose sharing was withdrawn;
 *  - the public check confirms the file number without personal data.
 *
 * The tests run in order and share the file they issue.
 */
import { expect, test, type Browser, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { REPORT_WORDS, signInAs, type PersonaId, streamed } from './helpers'

interface Seed {
  parties: Record<'creekVistaBuyer' | 'palmCourtBuyer', string>
}

function seed(): Seed {
  return JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'seed.json'), 'utf8')) as Seed
}

async function as(browser: Browser, persona: PersonaId, width = 1440): Promise<Page> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'en-AE', timezoneId: 'Asia/Dubai', viewport: { width, height: 900 }, acceptDownloads: true })
  const page = await context.newPage()
  await signInAs(page, persona)
  return page
}

const issued = { fileId: '', fileNumber: '', pdf: Buffer.alloc(0) }

/* The server runs in dev mode, which compiles each route on first use. */
test.describe.configure({ mode: 'serial', timeout: 120_000 })

test('the officer issues a buyer file for a cleared buyer, and it is not visible to the developer before sharing', async ({ browser }) => {
  const officer = await as(browser, 'officer')
  await officer.goto(`/console/parties/${seed().parties.creekVistaBuyer}`)
  await streamed(officer)
  const panel = officer.getByRole('region', { name: 'Buyer file' }).getByTestId('buyer-file-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByTestId('share-consent')).toContainText('agreed')
  const before = await panel.getByTestId('buyer-file-versions').locator('> li').count()
  await panel.getByRole('button', { name: 'Issue a new version' }).click()
  await expect(officer.getByText('Buyer file issued').first()).toBeVisible()
  await expect(panel.getByTestId('buyer-file-versions').locator('> li')).toHaveCount(before + 1)
  const newest = panel.getByTestId('buyer-file-versions').locator('> li').first()
  issued.fileNumber = (await newest.getAttribute('data-file-number')) ?? ''
  expect(issued.fileNumber).toMatch(/^IL-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/)
  const href = (await newest.getByTestId('officer-download').getAttribute('href')) ?? ''
  issued.fileId = decodeURIComponent(/\/app\/files\/([^/]+)\/pdf$/.exec(href)?.[1] ?? '')
  expect(issued.fileId).not.toBe('')
  await expect(newest.getByText('Not shared with anyone.')).toBeVisible()

  /* The officer's own PDF download works and is a PDF. */
  const response = await officer.request.get(href)
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toBe('application/pdf')

  /* Not shared yet: the developer gets the same calm answer as for a file that does not exist. */
  const developer = await as(browser, 'developer-owner')
  expect((await developer.goto(`/developer/files/${encodeURIComponent(issued.fileId)}`))?.status()).toBe(404)
  await expect(developer.getByTestId('not-found')).toBeVisible()
  await expect(developer.locator(`[data-file-number="${issued.fileNumber}"]`)).toHaveCount(0)
  expect((await developer.request.get(`/developer/files/${encodeURIComponent(issued.fileId)}/pdf`, { maxRedirects: 0 })).status()).toBe(404)
  await developer.goto('/developer')
  await streamed(developer)
  await expect(developer.locator(`[data-file-number="${issued.fileNumber}"]`)).toHaveCount(0)
  await officer.context().close()
  await developer.context().close()
})

test('the officer cannot issue for a buyer who is not cleared', async ({ browser }) => {
  const officer = await as(browser, 'officer')
  await officer.goto(`/console/parties/${seed().parties.palmCourtBuyer}`)
  await streamed(officer)
  const panel = officer.getByRole('region', { name: 'Buyer file' }).getByTestId('buyer-file-panel')
  await expect(panel.getByTestId('buyer-file-not-cleared')).toBeVisible()
  await expect(panel.getByTestId('issue-buyer-file')).toHaveCount(0)
  await officer.context().close()
})

test('the officer shares the file with Demo Developments, which the buyer agreed to', async ({ browser }) => {
  const officer = await as(browser, 'officer')
  await officer.goto(`/console/parties/${seed().parties.creekVistaBuyer}`)
  await streamed(officer)
  const newest = officer.locator(`[data-file-number="${issued.fileNumber}"]`)
  const form = newest.getByTestId('share-buyer-file')
  await form.getByRole('combobox').click()
  await officer.getByRole('option', { name: 'Demo Developments' }).click()
  await newest.getByRole('button', { name: 'Share with developer' }).click()
  await expect(officer.getByText('Shared with developer').first()).toBeVisible()
  await expect(newest.getByTestId('file-shares')).toContainText('Demo Developments')
  await expect(newest.getByTestId('access-log')).toHaveCount(0)
  await officer.context().close()
})

test('the developer finds, opens and downloads the file, and the officer sees each read in the access log', async ({ browser }) => {
  const developer = await as(browser, 'developer-member')
  await developer.goto(`/developer?q=${encodeURIComponent(issued.fileNumber)}`)
  await streamed(developer)
  const card = developer.locator(`[data-file-number="${issued.fileNumber}"]`)
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Demo Buyer Rahman')
  await expect(card).toContainText('Open until the broker withdraws it')
  await card.getByRole('link', { name: /Open the buyer file/ }).click()
  await developer.waitForURL(/\/developer\/files\//)
  const view = developer.getByTestId('developer-file')
  await expect(view.getByRole('heading', { level: 1 })).toHaveText('Demo Buyer Rahman')
  await expect(view.getByTestId('file-checks')).toContainText('Identity')
  /* The file speaks for the buyer only: the deal itself has no decision yet, and the developer is not told where it stands. */
  await expect(view).toContainText('Cleared')
  await expect(view).not.toContainText('With compliance')
  await expect(view.getByTestId('root-hash')).toHaveText(/^[0-9a-f]{64}$/)
  const html = await developer.content()
  expect(html).not.toMatch(REPORT_WORDS)
  expect(html).not.toMatch(/Demo reason|rating/i)

  const [download] = await Promise.all([developer.waitForEvent('download'), view.getByTestId('download-pdf').click()])
  expect(download.suggestedFilename()).toBe(`${issued.fileNumber}.pdf`)
  issued.pdf = fs.readFileSync((await download.path()) ?? '')
  expect(issued.pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  const text = issued.pdf.toString('latin1')
  expect(text).toContain(issued.fileNumber)
  expect(text).not.toMatch(REPORT_WORDS)
  expect(text).not.toMatch(/With compliance/)
  await developer.context().close()

  const officer = await as(browser, 'officer')
  await officer.goto(`/console/parties/${seed().parties.creekVistaBuyer}`)
  await streamed(officer)
  const log = officer.locator(`[data-file-number="${issued.fileNumber}"]`).getByTestId('access-log')
  await expect(log).toContainText('Mariam Demo at Demo Developments')
  /* Four reads: the list she lands on after signing in, the search, the file page and the download. */
  await expect(log.locator('> li')).toHaveCount(4)
  await officer.context().close()
})

test('the developer verifies the PDF as issued, and a copy with one byte changed is refused', async ({ browser }) => {
  const developer = await as(browser, 'developer-owner', 390)
  await developer.goto('/developer/verify')
  await streamed(developer)
  await developer.locator('input[type="file"]').setInputFiles({ name: 'file.pdf', mimeType: 'application/pdf', buffer: issued.pdf })
  await developer.getByRole('button', { name: 'Verify file' }).click()
  const result = developer.getByTestId('verify-result')
  await expect(result).toHaveAttribute('data-state', 'verified')
  await expect(result).toContainText(issued.fileNumber)
  await expect(result.getByRole('link', { name: 'Open this file' })).toBeVisible()

  const changed = Buffer.from(issued.pdf)
  const at = changed.indexOf('Demo Buyer Rahman')
  expect(at).toBeGreaterThan(0)
  changed[at] = changed[at] === 0x58 ? 0x59 : 0x58
  await developer.locator('input[type="file"]').setInputFiles({ name: 'file.pdf', mimeType: 'application/pdf', buffer: changed })
  await developer.getByRole('button', { name: 'Verify file' }).click()
  await expect(result).toHaveAttribute('data-state', 'changed')
  await expect(result).toContainText('Refused')

  /* A pasted root hash, and one that is not a hash. */
  await developer.getByRole('button', { name: /Remove/ }).click()
  await developer.goto(`/developer/files/${encodeURIComponent(issued.fileId)}`)
  await streamed(developer)
  const rootHash = (await developer.getByTestId('root-hash').textContent())?.trim() ?? ''
  await developer.goto('/developer/verify')
  await streamed(developer)
  await developer.getByTestId('root-hash-input').fill(rootHash.toUpperCase())
  await developer.getByRole('button', { name: 'Verify file' }).click()
  await expect(developer.getByTestId('verify-result')).toHaveAttribute('data-state', 'verified')
  await developer.getByTestId('root-hash-input').fill('not a hash')
  await developer.getByRole('button', { name: 'Verify file' }).click()
  await expect(developer.getByText('That is not a root hash.')).toBeVisible()
  await developer.context().close()
})

test('the public check confirms the file number without personal data', async ({ page }) => {
  await page.goto(`/f/${issued.fileNumber}`)
  await streamed(page)
  const check = page.getByTestId('public-check')
  await expect(check).toHaveAttribute('data-state', 'verified')
  await expect(check).toContainText('Demo Realty')
  const html = await page.content()
  expect(html).not.toMatch(/Rahman|Creek Vista|702/)
  await page.getByLabel('Root hash').fill('0'.repeat(64))
  await page.getByRole('button', { name: 'Compare' }).click()
  await expect(page.getByTestId('compare-result')).toHaveAttribute('data-match', 'false')
  await page.goto('/f/IL-0000-0000-0000')
  await streamed(page)
  await expect(page.getByTestId('public-check')).toHaveAttribute('data-state', 'unknown')
})

test('after the officer withdraws sharing, the developer can no longer see or download the file', async ({ browser }) => {
  const officer = await as(browser, 'officer')
  await officer.goto(`/console/parties/${seed().parties.creekVistaBuyer}`)
  await streamed(officer)
  const newest = officer.locator(`[data-file-number="${issued.fileNumber}"]`)
  await newest.getByRole('button', { name: 'Withdraw sharing' }).click()
  await expect(officer.getByText('Sharing withdrawn').first()).toBeVisible()
  await expect(newest.getByTestId('file-shares').locator('> li[data-withdrawn="true"]')).toHaveCount(1)
  /*
   * Shares leftovers pass: this version cannot go to Demo Developments again
   * (question 352), so the share form no longer offers them, and says why.
   */
  await expect(newest.getByTestId('share-withdrawn-not-offered')).toHaveText(
    'One developer whose sharing of this version was withdrawn is not offered. Issue a new version to share it with them again.',
  )
  const form = newest.getByTestId('share-buyer-file')
  if ((await form.count()) > 0) {
    await form.getByRole('combobox').click()
    await expect(officer.getByRole('option', { name: 'Demo Developments' })).toHaveCount(0)
    await officer.keyboard.press('Escape')
  }
  await officer.context().close()

  const developer = await as(browser, 'developer-owner')
  await developer.goto('/developer')
  await streamed(developer)
  await expect(developer.locator(`[data-file-number="${issued.fileNumber}"]`)).toHaveCount(0)
  expect((await developer.goto(`/developer/files/${encodeURIComponent(issued.fileId)}`))?.status()).toBe(404)
  await expect(developer.getByTestId('not-found')).toBeVisible()
  expect((await developer.request.get(`/developer/files/${encodeURIComponent(issued.fileId)}/pdf`, { maxRedirects: 0 })).status()).toBe(404)
  await developer.context().close()
})

test('the portal pages work at phone and desktop widths, with keyboard focus visible', async ({ browser }) => {
  for (const width of [390, 1440]) {
    const developer = await as(browser, 'developer-owner', width)
    for (const [route, testId] of [['/developer', 'buyer-files'], ['/developer/projects', 'projects'], ['/developer/brokers', 'brokers'], ['/developer/settings', 'developer-people']] as const) {
      await developer.goto(route)
      await streamed(developer)
      await expect(developer.getByTestId(testId)).toBeVisible()
      const overflow = await developer.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${route} at ${width}`).toBeLessThanOrEqual(0)
      expect(await developer.content(), route).not.toMatch(REPORT_WORDS)
    }
    await developer.goto('/developer')
    await streamed(developer)
    const search = developer.getByRole('searchbox', { name: 'Search files' })
    await search.focus()
    await expect(search).toBeFocused()
    await expect.poll(() => search.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid')
    await developer.context().close()
  }
})

/*
 * Docs pass (brief 7.4): the portal home has a card per project with its files
 * this month, and /developer/projects shows this month beside all time. With
 * DEVELOPER_PROJECT_SHOTS=1 it saves docs/screens/developer/home-projects-<width>.png
 * and projects-counts-<width>.png at 390 and 1440, device scale factor 2, each under 1.5 MB.
 */
test('the portal home has a card per project with its files this month, and the projects page shows this month and all time', async ({ browser }) => {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'en-AE', timezoneId: 'Asia/Dubai', viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
    const developer = await context.newPage()
    await signInAs(developer, 'developer-owner')
    await developer.goto('/developer')
    await streamed(developer)
    const cards = developer.getByTestId('developer-project-card')
    await expect(cards.first()).toBeVisible()
    expect(await cards.count()).toBeGreaterThan(0)
    for (const card of await cards.all()) await expect(card.getByTestId('project-this-month')).toHaveText(/^(No files|One file|\d+ files) this month$/)
    await expect(developer.getByRole('link', { name: 'All projects' })).toHaveAttribute('href', '/developer/projects')
    expect(await developer.content()).not.toMatch(REPORT_WORDS)
    expect(await developer.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    /* Docs review: the phone shot is one screen, so it shows the project cards, not only the figures above them. */
    await developer.getByTestId('developer-projects').scrollIntoViewIfNeeded()
    await expect(developer.getByTestId('developer-projects')).toBeInViewport()
    await shot(developer, 'home-projects', width)

    await developer.goto('/developer?q=creek')
    await streamed(developer)
    await expect(developer.getByTestId('developer-projects')).toHaveCount(0)

    await developer.goto('/developer/projects')
    await streamed(developer)
    const counts = developer.getByTestId('project-counts')
    await expect(counts.first()).toBeVisible()
    for (const row of await counts.all()) {
      await expect(row.getByText('This month')).toBeVisible()
      await expect(row.getByText('All time')).toBeVisible()
      await expect(row.getByTestId('project-all-time')).toHaveText(/^(One buyer file|\d+ buyer files)$/)
    }
    expect(await developer.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await shot(developer, 'projects-counts', width)
    await context.close()
  }
})

async function shot(page: Page, name: string, width: number): Promise<void> {
  if (process.env['DEVELOPER_PROJECT_SHOTS'] !== '1') return
  const dir = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'developer')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${name}-${width}.png`)
  await page.screenshot({ path: file, fullPage: width >= 1000 })
  expect(fs.statSync(file).size, file).toBeLessThan(1_500_000)
}

test('an agent and a developer are kept out of each other\'s file pages', async ({ browser }) => {
  const agent = await as(browser, 'agent')
  const pdf = await agent.request.get(`/developer/files/${encodeURIComponent(issued.fileId)}/pdf`, { maxRedirects: 0 })
  expect(pdf.status()).toBe(404)
  const officerPdf = await agent.request.get(`/app/files/${encodeURIComponent(issued.fileId)}/pdf`, { maxRedirects: 0 })
  expect(officerPdf.status()).toBe(404)
  await agent.context().close()
  const developer = await as(browser, 'developer-owner')
  expect((await developer.request.get(`/app/files/${encodeURIComponent(issued.fileId)}/pdf`, { maxRedirects: 0 })).status()).toBe(404)
  await developer.context().close()
})
