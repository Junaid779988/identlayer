/**
 * The inspection pack export (M7), through the running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3111 E2E_DATA_NAME=inspection-e2e NEXT_DIST_DIR=.next-inspection \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3111' \
 *   node_modules/.bin/playwright test --project=inspection
 *
 * Acceptance (brief, M7):
 *  - The officer files the seeded STR on the declined deal, then exports a pack
 *    for a period that holds it and the Creek Vista REAR draft. The index lists both.
 *  - The ZIP downloaded from the pack page verifies against its manifest, and
 *    its root hash is the one shown on the page. A second download is identical.
 *  - An agent and a developer get nothing from any inspection address or download URL.
 */
import { expect, test, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { verifyInspectionZip } from '../../../packages/core/src/platform/inspection'
import { holdsDesktopLayout, signInAs, type PersonaId, streamed } from './helpers'

/** Demo people the shared helper does not list, with the page each lands on (src/server/personas.ts). */
const OTHER_HOMES = { 'dealer-sales': '/dealer', 'csp-staff': '/provider', 'dealer-officer': '/dealer/officer' } as const
type Outsider = PersonaId | keyof typeof OTHER_HOMES

async function signInAny(page: Page, persona: Outsider): Promise<void> {
  if (!(persona in OTHER_HOMES)) return signInAs(page, persona as PersonaId)
  const home = OTHER_HOMES[persona as keyof typeof OTHER_HOMES]
  await page.goto('/sign-in')
  await streamed(page)
  await page.locator(`button[data-persona="${persona}"]`).click()
  await page.waitForURL((url) => url.pathname === home)
}

const GOAML = 'DEMO-GOAML-STR-0907'
const state: { packId: string | null; rootHash: string | null } = { packId: null, rootHash: null }

/* Next keeps the page met before hidden in the document; only the shown one counts. */
function shown(page: Page, id: string) {
  return page.getByTestId(id).filter({ visible: true })
}

function heading(page: Page) {
  return page.locator('#main-content h1')
}

test.describe.configure({ mode: 'serial' })

test.describe('inspection pack', () => {
  test('the officer files the STR on the declined deal', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.goto('/console/reports')
    await streamed(page)
    const draft = shown(page, 'report-drafts').locator('> li[data-report-type="STR"]')
    await expect(draft).toHaveCount(1)
    await draft.getByRole('link', { name: /open/i }).click()
    await expect(shown(page, 'report-status')).toHaveAttribute('data-status', 'draft')
    await page.getByRole('button', { name: 'Mark ready to file' }).click()
    await expect(shown(page, 'report-status')).toHaveAttribute('data-status', 'ready')
    await shown(page, 'mark-filed-form').getByLabel('Reference from goAML').fill(GOAML)
    await page.getByRole('button', { name: 'Mark as filed in goAML' }).click()
    await expect(page.getByText('Marked as filed in goAML').first()).toBeVisible()
    await expect(shown(page, 'report-status')).toHaveAttribute('data-status', 'filed')
  })

  test('the officer exports a pack whose index lists the REAR draft and the filed STR', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.goto('/console/inspection')
    await streamed(page)
    await expect(heading(page)).toHaveText('Inspection pack')
    await expect(shown(page, 'inspection-packs')).toHaveCount(0)
    await expect(shown(page, 'inspection-not-held')).toContainText('Not held in identlayer')

    const form = shown(page, 'inspection-export')
    /* The form is a client component: wait until it answers before typing, or the typed period is lost to hydration. */
    await form.getByRole('radio', { name: 'Selected deals or parties' }).click()
    await expect(shown(page, 'inspection-choices')).toBeVisible()
    await form.getByRole('radio', { name: 'All deals' }).click()
    await form.getByLabel('From', { exact: true }).fill('2026-11-01')
    await form.getByLabel('To', { exact: true }).fill('2026-12-09')
    await form.getByRole('button', { name: 'Export inspection pack' }).click()
    await page.waitForURL(/\/console\/inspection\/[^/]+$/)
    /* The pack covers the period asked for, not the form's default. */
    await expect(heading(page)).toHaveText('Pack for 1 November 2026 to 9 December 2026')
    state.packId = decodeURIComponent(new URL(page.url()).pathname.split('/').at(-1) ?? '')
    state.rootHash = (await shown(page, 'inspection-root-hash').textContent())?.trim() ?? null
    expect(state.rootHash).toMatch(/^[0-9a-f]{64}$/)

    const reports = shown(page, 'preview-reports')
    await expect(reports.locator('li[data-report-type="REAR"][data-report-status="draft"]')).toHaveCount(1)
    const filed = reports.locator('li[data-report-type="STR"][data-report-status="filed"]')
    await expect(filed).toHaveCount(1)
    await expect(filed).toContainText(GOAML)
    await expect(shown(page, 'preview-not-held')).toBeVisible()
    await expect(shown(page, 'inspection-contents')).toContainText('index.pdf')

    /* The pack is listed on the inspection page. */
    await page.goto('/console/inspection')
    await streamed(page)
    await expect(shown(page, 'inspection-packs').locator(`li[data-pack="${state.packId}"][data-intact="yes"]`)).toHaveCount(1)
  })

  test('the ZIP manifest verifies, and a later download has the same hashes', async ({ page }) => {
    expect(state.packId).not.toBeNull()
    await signInAs(page, 'officer')
    const url = `/console/inspection/${encodeURIComponent(state.packId ?? '')}/zip`
    const first = await page.request.get(url)
    expect(first.status()).toBe(200)
    expect(first.headers()['content-type']).toBe('application/zip')
    const bytes = new Uint8Array(await first.body())
    const result = await verifyInspectionZip(bytes, { expectedRootHash: state.rootHash ?? '' })
    expect(result.ok, result.ok ? '' : result.reason).toBe(true)
    expect(result.rootHash).toBe(state.rootHash)

    const second = new Uint8Array(await (await page.request.get(url)).body())
    expect(createHash('sha256').update(second).digest('hex')).toBe(createHash('sha256').update(bytes).digest('hex'))

    const pdf = await page.request.get(`/console/inspection/${encodeURIComponent(state.packId ?? '')}/pdf`)
    expect(pdf.status()).toBe(200)
    expect(Buffer.from(await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-')

    /* Each download is in the access log of the pack. */
    await page.goto(`/console/inspection/${encodeURIComponent(state.packId ?? '')}`)
    await streamed(page)
    await expect(shown(page, 'inspection-access').locator('li')).toHaveCount(4)
    await expect(shown(page, 'inspection-zip-hash')).toHaveText(createHash('sha256').update(bytes).digest('hex'))
  })

  test('the pages hold their layout at 1440px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await signInAs(page, 'officer')
    for (const route of ['/console/inspection', `/console/inspection/${encodeURIComponent(state.packId ?? '')}`]) {
      await page.goto(route)
      await streamed(page)
      await expect(heading(page)).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, route).toBeLessThanOrEqual(0)
      await holdsDesktopLayout(page, route)
    }
  })

  test('the pages work at 390px and the export is keyboard reachable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signInAs(page, 'deputy')
    await page.goto('/console/inspection')
    await streamed(page)
    await expect(shown(page, 'inspection-export')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    /* Reached by the keyboard from the page, with a visible focus ring. */
    const from = shown(page, 'inspection-export').getByLabel('From', { exact: true })
    for (let i = 0; i < 60 && !(await from.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press('Tab')
    await expect(from).toBeFocused()
    const ring = await from.evaluate((el) => {
      const style = getComputedStyle(el)
      return { outline: style.outlineStyle, width: style.outlineWidth, shadow: style.boxShadow }
    })
    expect(ring.outline !== 'none' || ring.shadow !== 'none', JSON.stringify(ring)).toBe(true)
    await page.goto(`/console/inspection/${encodeURIComponent(state.packId ?? '')}`)
    await streamed(page)
    await expect(shown(page, 'inspection-preview')).toBeVisible()
    const overflowDetail = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflowDetail).toBeLessThanOrEqual(0)
  })

  test('the owner sees the packs and downloads one, written to the access log in their name (brief 5)', async ({ page }) => {
    await signInAs(page, 'owner')
    await page.goto('/console/inspection')
    await streamed(page)
    await expect(shown(page, 'inspection-refusal')).toHaveCount(0)
    await expect(shown(page, 'inspection-export')).toBeVisible()
    const html = await (await page.request.get('/console/inspection')).text()
    expect(html).toContain(state.packId ?? 'no-pack')
    const download = await page.request.get(`/console/inspection/${encodeURIComponent(state.packId ?? '')}/zip`)
    expect(download.status()).toBe(200)
    const zip = new Uint8Array(await download.body())
    expect((await verifyInspectionZip(zip, { expectedRootHash: state.rootHash ?? '' })).ok).toBe(true)
    /* The download is on the pack page's access list, by the owner's name. */
    await page.goto(`/console/inspection/${encodeURIComponent(state.packId ?? '')}`)
    await streamed(page)
    await expect(shown(page, 'inspection-access')).toContainText('Omar Demo')
  })
})

test.describe('no tipping off', () => {
  /* Agents, a viewer, sales staff of other sectors, developers, platform staff, a managed officer not named here, and another organisation's officer. */
  const OUTSIDERS = ['agent', 'agent-2', 'viewer', 'dealer-sales', 'csp-staff', 'developer-owner', 'developer-member', 'platform-admin', 'managed-officer', 'dealer-officer'] as const satisfies readonly Outsider[]
  const REPORT_TYPES = /\b(REAR|STR|SAR|PNMR|CNMR)\b/

  for (const persona of OUTSIDERS) {
    test(`${persona} gets nothing from any inspection address or download`, async ({ page }) => {
      expect(state.packId).not.toBeNull()
      await signInAny(page, persona)
      const id = encodeURIComponent(state.packId ?? '')
      for (const route of ['/console/inspection', `/console/inspection/${id}`]) {
        const response = await page.request.get(route)
        const html = await response.text()
        /* The detail address carries the id the person typed; only the list must not hold it. */
        if (route === '/console/inspection') expect(html, `${persona} ${route}`).not.toContain(state.packId ?? 'no-pack')
        expect(html, `${persona} ${route}`).not.toContain(state.rootHash ?? 'no-hash')
        expect(html, `${persona} ${route}`).not.toContain(GOAML)
        /* Another organisation's officer has an inspection page of their own: only Demo Realty's pack must not reach them. */
        if (persona === 'dealer-officer') continue
        expect(html, `${persona} ${route}`).not.toMatch(REPORT_TYPES)
        expect(html, `${persona} ${route}`).not.toMatch(/inspection pack|goaml|Export a pack/i)
      }
      for (const format of ['zip', 'pdf']) {
        const download = await page.request.get(`/console/inspection/${id}/${format}`)
        expect(download.status(), `${persona} ${format}`).toBe(404)
        expect((await download.body()).length).toBe(0)
      }
    })
  }
})
