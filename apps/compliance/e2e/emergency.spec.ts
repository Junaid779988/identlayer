/**
 * Emergency access for platform staff (brief, section 5), through the running
 * app: the platform admin opens one organisation's records with a written
 * reason and a time limit, reads them read only, and the organisation's owner
 * and officers see it on their audit page. Nobody outside compliance is sent
 * anything about it.
 *
 * It runs on its own server, port and data directory:
 *
 *   E2E_PORT=3201 E2E_DATA_NAME=emergency-e2e NEXT_DIST_DIR=.next-emergency \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3201' \
 *   node_modules/.bin/playwright test --project=emergency
 *
 * against a production build already made with the same NEXT_DIST_DIR. The
 * end of a grant is tested in the use-case and store tests, where the clock can
 * be moved (src/server/usecases/emergencyAccess.test.ts).
 */
import { expect, test, type Page } from '@playwright/test'
import { dubaiDate } from '../../../packages/core/src/platform/dubai-date'
import { readZip } from '../../../packages/core/src/platform/inspection-zip'
import { holdsDesktopLayout, REPORT_WORDS, signInAs, streamed, type PersonaId } from './helpers'

test.describe.configure({ mode: 'serial' })

const REASON = 'Demo Realty owner asked us to check why a record page fails'
let grantPath = ''

async function sentTo(page: Page, route: string): Promise<string> {
  const html = await page.request.get(route, { maxRedirects: 0 })
  const rsc = await page.request.get(route, { maxRedirects: 0, headers: { RSC: '1' } })
  return `${await html.text()}\n${await rsc.text()}`
}

test('the platform admin reads nothing of a customer by default, and a grant needs a reason', async ({ page }) => {
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/emergency')
  await streamed(page)
  await expect(page.getByTestId('emergency-access-log')).toHaveCount(0)
  const form = page.getByTestId('emergency-access-form')
  await form.getByRole('button', { name: 'Open emergency access' }).click()
  await expect(form.getByText('Choose the organisation.')).toBeVisible()
  await expect(form.getByText('Write the reason.')).toBeVisible()
  /* An address for a grant that does not exist is the same 404 as any unknown record. */
  const missing = await page.request.get('/admin/emergency/not-a-grant')
  expect(missing.status()).toBe(404)
})

test('the platform admin opens Demo Realty for one hour with a reason, and reads its records read only', async ({ page }) => {
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/emergency')
  await streamed(page)
  const form = page.getByTestId('emergency-access-form')
  await form.getByRole('combobox').click()
  await page.getByRole('option', { name: 'Demo Realty', exact: true }).click()
  await form.getByRole('radio', { name: 'One hour' }).check()
  await form.getByLabel('Reason').fill(REASON)
  await form.getByRole('button', { name: 'Open emergency access' }).click()
  await page.waitForURL(/\/admin\/emergency\/[^/]+$/)
  grantPath = new URL(page.url()).pathname
  await streamed(page)
  const record = page.getByTestId('emergency-record')
  await expect(record.getByRole('heading', { level: 1, name: 'Demo Realty' })).toBeVisible()
  await expect(record.getByText(/Read only, until/)).toBeVisible()
  await expect(record.getByTestId('emergency-record-facts')).toContainText(REASON)
  expect(await record.getByTestId('emergency-record-reports').locator('li').count()).toBeGreaterThan(0)
  await expect(record.getByTestId('emergency-record-events').getByText('Compliance only').first()).toBeVisible()
  /* A long record shows its newest 50 events and says how many there are. */
  await expect(record.getByTestId('emergency-record-events').locator('li')).toHaveCount(50)
  await expect(record.getByTestId('emergency-record-events-shown')).toContainText(/The newest 50 of \d+ events\./)
  /* Read only: the page offers nothing to act on. */
  await expect(record.getByRole('button')).toHaveCount(0)
  await expect(record.locator('form')).toHaveCount(0)

  await page.goto('/admin/emergency')
  await streamed(page)
  const line = page.getByTestId('emergency-access-log').locator('li').first()
  await expect(line).toContainText('Adam Demo for Demo Realty')
  await expect(line).toContainText('Open now')
  await expect(line).toContainText(REASON)
  await expect(line.getByTestId('open-emergency-record')).toHaveAttribute('href', grantPath)
})

test('the same admin cannot open a second grant while one is open', async ({ page }) => {
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/emergency')
  await streamed(page)
  const form = page.getByTestId('emergency-access-form')
  await form.getByRole('combobox').click()
  await page.getByRole('option', { name: 'Demo Realty', exact: true }).click()
  await form.getByLabel('Reason').fill('Demo second grant for the same organisation')
  await form.getByRole('button', { name: 'Open emergency access' }).click()
  await expect(form.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/emergency$/)
  await expect(page.getByTestId('emergency-access-log').locator('li')).toHaveCount(1)
})

for (const persona of ['officer', 'owner'] as const satisfies readonly PersonaId[]) {
  test(`the ${persona} of Demo Realty sees the grant, its reason, its time limit and what was read on the audit page`, async ({ page }) => {
    await signInAs(page, persona)
    await page.goto('/console/audit')
    await streamed(page)
    const grant = page.getByTestId('emergency-access').locator('li[data-grant]')
    await expect(grant).toHaveCount(1)
    await expect(grant).toContainText('Adam Demo')
    await expect(grant).toContainText('Open now')
    await expect(grant).toContainText(REASON)
    await expect(grant).toContainText(/From .+ until .+/)
    await expect(grant.getByTestId('emergency-access-reads')).toContainText('The list of reports')
    await expect(grant.getByTestId('emergency-access-reads')).toContainText('The event record')
    /* The grant is on the record too, as a compliance only event. */
    await page.goto('/console/audit?subject=emergency_access')
    await streamed(page)
    await expect(page.locator('[data-testid="audit-events"] li[data-officer-only="yes"]')).toHaveCount(1)
  })
}

test('the officer\'s inspection pack holds the reads made under the grant in its access log, without report content', async ({ page }) => {
  expect(grantPath).not.toBe('')
  const grantId = decodeURIComponent(grantPath.split('/').pop() ?? '')
  await signInAs(page, 'officer')
  await page.goto('/console/inspection')
  await streamed(page)
  const form = page.getByTestId('inspection-export').filter({ visible: true })
  /* The form is a client component: wait until it answers before typing. */
  await form.getByRole('radio', { name: 'Selected deals or parties' }).click()
  await form.getByRole('radio', { name: 'All deals' }).click()
  await form.getByLabel('From', { exact: true }).fill('2026-11-01')
  /* The reads are dated on their Dubai day (core withinPeriod), so the period ends on today's Dubai date: the UTC date ended it a day early from 20:00 UTC. */
  await form.getByLabel('To', { exact: true }).fill(dubaiDate(new Date()))
  await form.getByRole('button', { name: 'Export inspection pack' }).click()
  await page.waitForURL(/\/console\/inspection\/[^/]+$/)
  await streamed(page)
  const packId = decodeURIComponent(new URL(page.url()).pathname.split('/').at(-1) ?? '')
  const zip = await page.request.get(`/console/inspection/${encodeURIComponent(packId)}/zip`)
  expect(zip.status()).toBe(200)
  const entry = readZip(new Uint8Array(await zip.body())).find((item) => item.path === 'record/access-log.json')
  expect(entry).toBeDefined()
  const log = JSON.parse(new TextDecoder().decode(entry!.bytes)) as Array<Record<string, unknown>>
  const reads = log.filter((row) => row['kind'] === 'emergency_read')
  expect(reads.length).toBeGreaterThan(0)
  for (const row of reads) expect(row).toMatchObject({ emergencyAccessId: grantId, viewer: 'Adam Demo', organisation: 'Demo Platform', grant: { reason: REASON } })
  expect(reads.map((row) => row['subjectType'])).toEqual(expect.arrayContaining(['report_list', 'event_list']))
  expect(JSON.stringify(reads)).not.toMatch(/grounds|payload|narrative/i)
  /* Nobody outside compliance can download it. */
  for (const persona of ['agent', 'viewer', 'platform-admin'] as const satisfies readonly PersonaId[]) {
    await page.context().clearCookies()
    await signInAs(page, persona)
    const refused = await page.request.get(`/console/inspection/${encodeURIComponent(packId)}/zip`, { maxRedirects: 0 })
    expect(refused.status(), persona).not.toBe(200)
  }
})

test('the holder\'s grant opens nothing for anyone else, and Demo Estates sees no trace of it', async ({ page }) => {
  expect(grantPath).not.toBe('')
  for (const persona of ['officer', 'owner', 'agent', 'managed-officer'] as const satisfies readonly PersonaId[]) {
    await signInAs(page, persona)
    const sent = await sentTo(page, grantPath)
    expect(sent, `${persona} ${grantPath}`).not.toContain(REASON)
    expect(sent, `${persona} ${grantPath}`).not.toContain('emergency-record')
    await page.context().clearCookies()
  }
})

for (const persona of ['agent', 'agent-2', 'viewer', 'developer-owner', 'developer-member'] as const satisfies readonly PersonaId[]) {
  test(`${persona} is sent nothing about the emergency access on any page`, async ({ page }) => {
    test.setTimeout(120_000)
    await signInAs(page, persona)
    const grantId = grantPath.split('/').pop() ?? ''
    expect(grantId).not.toBe('')
    for (const route of ['/app', '/app/deals', '/app/parties', '/app/team', '/app/settings', '/console', '/console/audit', '/developer', '/admin', '/admin/emergency', grantPath]) {
      const sent = await sentTo(page, route)
      expect(sent, `${persona} ${route}`).not.toContain(REASON)
      /* The grant's own address carries its id in the router payload, as any address does. Every other page must not. */
      if (route !== grantPath) expect(sent, `${persona} ${route}`).not.toContain(grantId)
      expect(sent, `${persona} ${route}`).not.toMatch(/emergency-access|Emergency access by the platform team|Open emergency access/)
      expect(sent, `${persona} ${route}`).not.toMatch(REPORT_WORDS)
    }
  })
}

/*
 * Design at 390 and 1440 (review): the request form and list, the record read
 * under the grant, and the customer's audit section fit the width with no
 * sideways scroll, and every status shows an icon beside its label.
 * EMERGENCY_SHOTS=<dir> also writes a screenshot of each for a person to look at.
 */
for (const width of [390, 1440] as const) {
  test(`the emergency access screens fit at ${width}`, async ({ page }) => {
    expect(grantPath).not.toBe('')
    await page.setViewportSize({ width, height: 900 })
    const screens: Array<[PersonaId, string, string]> = [
      ['platform-admin', '/admin/emergency', 'emergency-access-log'],
      ['platform-admin', grantPath, 'emergency-record'],
      ['officer', '/console/audit', 'emergency-access'],
    ]
    for (const [persona, route, testId] of screens) {
      await signInAs(page, persona)
      await page.goto(route)
      await streamed(page)
      const part = page.getByTestId(testId)
      await expect(part).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${route} at ${width}`).toBeLessThanOrEqual(0)
      const box = await part.boundingBox()
      expect(box, `${route} at ${width}`).not.toBeNull()
      expect(box!.x + box!.width, `${route} at ${width}`).toBeLessThanOrEqual(width)
      if (width === 1440) await holdsDesktopLayout(page, route)
      if (testId === 'emergency-access') {
        /* Each grant is a row card: 16 to 20 px inside (brief 6.6), 16 on the spacing scale, at both widths. */
        const paddings = await part.locator('> li').evaluateAll((rows) => rows.map((row) => getComputedStyle(row).paddingTop))
        expect(paddings.length, `${route} at ${width}`).toBeGreaterThan(0)
        for (const padding of paddings) expect(Number.parseFloat(padding), `grant row padding at ${width}`).toBeLessThanOrEqual(20)
      }
      if (testId !== 'emergency-record') {
        const pill = part.locator('li').first()
        await expect(pill.locator('svg').first()).toBeVisible()
      }
      const dir = process.env.EMERGENCY_SHOTS
      if (dir) await page.screenshot({ path: `${dir}/${route.replace(/[^a-z]+/gi, '-').replace(/^-|-$/g, '')}-${width}.png`, fullPage: true })
      await page.context().clearCookies()
    }
  })
}
