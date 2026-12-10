/**
 * The compliance programme (M8): business risk assessment, policies and
 * training, through the running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3112 E2E_DATA_NAME=programme-e2e NEXT_DIST_DIR=.next-programme-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3112' \
 *   node_modules/.bin/playwright test --project=programme
 *
 * Acceptance (brief, M8):
 *  - The officer drafts, signs off and revises the business risk assessment,
 *    and both versions stay viewable.
 *  - A policy with a review date in the past shows as overdue.
 *  - A team member with no training on record shows as outstanding.
 *  - An agent cannot open any of these addresses, post to the policy upload
 *    route or download a policy document.
 */
import fs from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { holdsDesktopLayout, signInAs, streamed } from './helpers'

const FACTORS = ['customers', 'countries', 'products_services', 'transactions', 'delivery_channels', 'proliferation_financing', 'new_technologies'] as const
const state: { courseId: string | null } = { courseId: null }

/* Next keeps the page met before hidden in the document; only the shown one counts. */
function shown(page: Page, id: string): Locator {
  return page.getByTestId(id).filter({ visible: true })
}

function heading(page: Page): Locator {
  return page.locator('#main-content h1')
}

async function choose(scope: Locator, group: RegExp, option: string): Promise<void> {
  await scope.getByRole('radiogroup', { name: group }).getByRole('radio', { name: option, exact: true }).click()
}

test.describe.configure({ mode: 'serial' })

test.describe('business risk assessment', () => {
  test('the officer drafts the assessment and signs it off', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.goto('/console/risk')
    await streamed(page)
    await page.waitForLoadState('networkidle')
    await expect(heading(page)).toHaveText('Business risk assessment')
    await expect(shown(page, 'risk-status')).toContainText('Not started')
    /* Not started is no status: the neutral treatment, not the orange of a hold. */
    await expect(shown(page, 'risk-status').locator('[data-status="not-started"]')).toBeVisible()
    await expect(shown(page, 'risk-status').locator('[data-status="hold"]')).toHaveCount(0)
    await expect(shown(page, 'risk-status')).not.toHaveClass(/bg-hold-50/)

    const builder = shown(page, 'bra-builder')
    await builder.locator('textarea[name="methodology"]').fill('Demo method: likelihood and impact on a three by three matrix, then controls.')
    await choose(builder, /^Risk appetite/, 'Medium')
    await builder.locator('textarea[name="nationalAssessment"]').fill('Demo note: the sector is rated high in the guidance, so customer checks are kept strict.')
    for (const id of FACTORS) {
      const factor = builder.locator(`[data-factor="factor-${id}"]`)
      await choose(factor, /^Likelihood/, 'Low')
      await choose(factor, /^Impact/, 'Low')
      await expect(factor.getByTestId(`inherent-${id}`)).toContainText('Low')
      await factor.locator(`textarea[name="${id}-controls"]`).fill(`Demo controls for ${id}.`)
      await choose(factor, /^How strong are the controls/, 'Strong')
      await choose(factor, /^Residual risk/, 'Low')
    }
    await choose(builder, /^Overall residual risk/, 'Low')
    await expect(shown(page, 'bra-gaps')).toHaveAttribute('data-gaps', '0')
    await builder.getByRole('button', { name: 'Save draft' }).click()
    await expect(page.getByText('Draft saved', { exact: true })).toBeVisible()

    const signOff = shown(page, 'sign-off-form')
    await expect(signOff).toBeVisible()
    await expect(signOff.locator('input[name="reviewDue"]')).not.toHaveValue('')
    await page.getByRole('button', { name: 'Sign off', exact: true }).click()
    await expect(page.getByText('Assessment signed off', { exact: true })).toBeVisible()
    await expect(shown(page, 'risk-status')).toContainText('Signed off')
    await expect(shown(page, 'bra-versions').locator('[data-version="1"]')).toContainText('Signed off')
  })

  test('the officer revises it, signs the revision off, and both versions stay viewable', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.goto('/console/risk')
    await streamed(page)
    /* Type only once the builder has hydrated, as a person would. */
    await page.waitForLoadState('networkidle')
    const builder = shown(page, 'bra-builder')
    const method = builder.locator('textarea[name="methodology"]')
    await expect(method).toHaveValue('Demo method: likelihood and impact on a three by three matrix, then controls.')
    await method.fill('Demo method, revised: likelihood and impact, then controls, reviewed each quarter.')
    await expect(method).toHaveValue('Demo method, revised: likelihood and impact, then controls, reviewed each quarter.')
    await builder.getByRole('button', { name: 'Save draft' }).click()
    await expect(page.getByText('Draft saved', { exact: true })).toBeVisible()
    await expect(shown(page, 'bra-versions').locator('[data-version="2"]')).toContainText('Draft')
    await page.getByRole('button', { name: 'Sign off', exact: true }).click()
    await expect(page.getByText('Assessment signed off', { exact: true })).toBeVisible()
    await expect(shown(page, 'bra-versions').locator('[data-version="2"]')).toContainText('Signed off')
    await expect(shown(page, 'bra-versions').locator('[data-version="1"]')).toContainText('Signed off')

    await page.goto('/console/risk/versions/1')
    await streamed(page)
    await expect(heading(page)).toHaveText('Business risk assessment, version 1')
    await expect(page.getByText('Demo method: likelihood and impact on a three by three matrix, then controls.')).toBeVisible()
    await expect(page.getByText('This is the first version.')).toBeVisible()

    await page.goto('/console/risk/versions/2')
    await streamed(page)
    await expect(heading(page)).toHaveText('Business risk assessment, version 2')
    const change = shown(page, 'bra-changes').locator('[data-change="whole:methodology"]')
    await expect(change.locator('[data-side="before"]')).toContainText('Demo method: likelihood and impact on a three by three matrix, then controls.')
    await expect(change.locator('[data-side="after"]')).toHaveText(/^\s*After\s*Demo method, revised: likelihood and impact, then controls, reviewed each quarter\.\s*$/)
    /* Only the method changed. */
    await expect(shown(page, 'bra-changes').locator('[data-change]')).toHaveCount(1)
  })
})

test.describe('policies', () => {
  test('a policy with a review date in the past shows as overdue', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.goto('/console/policies')
    await streamed(page)
    await expect(heading(page)).toHaveText('Policies and procedures')
    const row = shown(page, 'policy-register').locator('[data-topic="training"]')
    await expect(row.locator('[data-policy-status]')).toHaveAttribute('data-policy-status', 'missing')

    await page.goto('/console/policies/training')
    await streamed(page)
    await page.waitForLoadState('networkidle')
    const editor = shown(page, 'policy-editor')
    await editor.locator('input[name="title"]').fill('Demo staff training policy')
    await editor.getByRole('combobox', { name: /^Owner/ }).click()
    await page.getByRole('option', { name: /Sara Demo/ }).click()
    await editor.locator('input[name="reviewDue"]').fill('2026-11-01')
    await editor.locator('textarea[name="body"]').fill('Demo policy text. Every agent is trained before their first deal.')
    await editor.getByRole('button', { name: 'Save version' }).click()
    await expect(page.getByText('Version saved', { exact: true })).toBeVisible()
    await expect(shown(page, 'policy-versions').locator('[data-version="1"]')).toContainText('Not approved')

    await page.getByRole('button', { name: 'Approve policy' }).click()
    await expect(page.getByText('Policy approved', { exact: true })).toBeVisible()
    await expect(shown(page, 'policy-facts').locator('[data-policy-status]')).toHaveAttribute('data-policy-status', 'review_overdue')

    await page.goto('/console/policies')
    await streamed(page)
    await expect(row.locator('[data-policy-status]')).toHaveAttribute('data-policy-status', 'review_overdue')
    await expect(row).toContainText('Review overdue')
    await expect(shown(page, 'policies-overdue')).toContainText('1')
  })
})

test.describe('training', () => {
  test('a team member with no training on record shows as outstanding', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.goto('/console/training')
    await streamed(page)
    await expect(heading(page)).toHaveText('Training')
    const team = shown(page, 'training-team')
    await expect(team.locator('[data-member="user-demo-agent"] [data-training-status]')).toHaveAttribute('data-training-status', 'outstanding')
    await expect(team.locator('[data-member="user-demo-viewer"]')).toContainText('not confirmed')
    await expect(team.locator('[data-member="user-demo-viewer"] [data-training-status]')).toHaveText('Not confirmed')
    /* Not confirmed is no status: the row's dot is neutral, not the green of complete. */
    const viewerDot = team.locator('[data-member="user-demo-viewer"] + span')
    await expect(viewerDot).toHaveClass(/bg-ink-3/)
    await expect(viewerDot).not.toHaveClass(/bg-cleared-500/)
    await page.waitForLoadState('networkidle')

    const form = shown(page, 'course-form')
    await form.locator('input[name="title"]').fill('Demo frontline course')
    await form.getByRole('checkbox', { name: 'Red flags and how money laundering happens in your business' }).click()
    await form.getByRole('checkbox', { name: 'Agent', exact: true }).click()
    await page.getByRole('button', { name: 'Save course' }).click()
    await expect(page.getByText('Course saved', { exact: true })).toBeVisible()
    const course = shown(page, 'training-courses').locator('[data-course]').first()
    await expect(course).toContainText('Demo frontline course')
    state.courseId = await course.getAttribute('data-course')

    await page.goto(`/console/training/${state.courseId}`)
    await streamed(page)
    await page.waitForLoadState('networkidle')
    /* A person whose training is not confirmed has no status: a neutral dot, never the green of complete. */
    const notConfirmedDots = await shown(page, 'course-people').locator('[data-member]:has([data-training-status="not_required"]) + span').evaluateAll((dots) => dots.map((dot) => dot.className))
    for (const dot of notConfirmedDots) expect(dot).toContain('bg-ink-3')
    const record = shown(page, 'record-form')
    await record.getByRole('checkbox', { name: /^Demo Agent/ }).click()
    await record.locator('input[name="completedOn"]').fill('2026-12-01')
    await record.locator('textarea[name="evidence"]').fill('Demo attendance sheet DEMO-TRAIN-0001')
    await page.getByRole('button', { name: 'Record training' }).click()
    await expect(page.getByText('Training recorded', { exact: true })).toBeVisible()
    await expect(shown(page, 'course-people').locator('[data-member="user-demo-agent"] [data-training-status]')).toHaveAttribute('data-training-status', 'complete')

    await page.goto('/console/training')
    await streamed(page)
    await expect(team.locator('[data-member="user-demo-agent"] [data-training-status]')).toHaveAttribute('data-training-status', 'complete')
    await expect(team.locator('[data-member="user-demo-agent-2"] [data-training-status]')).toHaveAttribute('data-training-status', 'outstanding')
  })
})

test.describe('layout', () => {
  test('each programme page fits a 390 pixel screen and a 1440 pixel one', async ({ page }) => {
    await signInAs(page, 'officer')
    const routes = ['/console/risk', '/console/risk/versions/2', '/console/policies', '/console/policies/training', '/console/training', `/console/training/${state.courseId ?? 'course-none'}`]
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      for (const route of routes) {
        await page.goto(route)
        await streamed(page)
        await expect(heading(page)).toBeVisible()
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        expect(overflow, `${route} at ${width}`).toBeLessThanOrEqual(0)
        if (width === 1440) await holdsDesktopLayout(page, route)
      }
    }
  })

  test('the policy editor is reached by keyboard', async ({ page }) => {
    await signInAs(page, 'officer')
    await page.goto('/console/policies/training')
    await streamed(page)
    const title = shown(page, 'policy-editor').locator('input[name="title"]')
    for (let step = 0; step < 80 && !(await title.evaluate((node) => node === document.activeElement)); step += 1) await page.keyboard.press('Tab')
    await expect(title).toBeFocused()
  })
})

test.describe('who may open the programme', () => {
  for (const persona of ['agent', 'agent-2', 'viewer', 'developer-owner', 'developer-member', 'managed-officer', 'platform-admin'] as const) {
    test(`${persona} gets nothing from any programme address`, async ({ page }) => {
      await signInAs(page, persona)
      const routes = ['/console/risk', '/console/risk/versions/1', '/console/risk/versions/2', '/console/policies', '/console/policies/training', '/console/training', `/console/training/${state.courseId ?? 'course-none'}`]
      for (const route of routes) {
        const html = await (await page.request.get(route, { maxRedirects: 0 })).text()
        expect(html, `${persona} ${route}`).toContain('not-for-you')
        expect(html, `${persona} ${route}`).not.toMatch(/data-testid[^a-z]{1,6}(bra-builder|bra-versions|bra-changes|risk-status|policy-register|policy-editor|policy-versions|training-team|training-courses|course-people|record-form|course-form)\b/)
        expect(html, `${persona} ${route}`).not.toMatch(/Demo method|Demo staff training policy|Demo frontline course|DEMO-TRAIN-0001/)
      }
      await page.goto('/console/risk')
      await streamed(page)
      await expect(page.getByTestId('not-for-you')).toBeVisible()

      const upload = await page.request.post('/console/policies/training/save', {
        multipart: { title: 'Demo agent policy', ownerUserId: 'user-demo-agent', reviewDue: '2027-12-01', body: 'Demo text', basedOnVersionId: '' },
      })
      expect(await upload.json()).toMatchObject({ ok: false, code: 'not_permitted' })
      const download = await page.request.get('/console/policies/training/document/1', { maxRedirects: 0 })
      expect(download.status()).toBe(404)
    })
  }
})

test.describe('the owner reads and does not act', () => {
  test('the owner sees the programme with no form to save, sign, approve or record', async ({ page }) => {
    await signInAs(page, 'owner')
    await page.goto('/console/risk')
    await streamed(page)
    await expect(heading(page)).toHaveText('Business risk assessment')
    await expect(shown(page, 'bra-versions').locator('[data-version="2"]')).toContainText('Signed off')
    await expect(shown(page, 'read-only')).toBeVisible()
    await expect(page.getByTestId('bra-builder')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Sign off', exact: true })).toHaveCount(0)

    await page.goto('/console/policies/training')
    await streamed(page)
    await expect(page.getByTestId('policy-editor')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Approve policy' })).toHaveCount(0)

    await page.goto('/console/training')
    await streamed(page)
    await expect(shown(page, 'training-team')).toBeVisible()
    await expect(page.getByTestId('course-form')).toHaveCount(0)
    await page.goto(`/console/training/${state.courseId ?? 'course-none'}`)
    await streamed(page)
    await expect(page.getByTestId('record-form')).toHaveCount(0)

    const upload = await page.request.post('/console/policies/training/save', {
      multipart: { title: 'Demo owner policy', ownerUserId: 'user-demo-owner', reviewDue: '2027-12-01', body: 'Demo text', basedOnVersionId: '' },
    })
    expect(await upload.json()).toMatchObject({ ok: false, code: 'not_permitted' })
  })
})

/*
 * Screenshots of every programme page, filled in by the tests above. Only when
 * PROGRAMME_SCREENS names a directory, for example docs/screens/programme;
 * PROGRAMME_SCREENS_SCALE sets the device scale factor (default 2).
 */
test.describe('screens', () => {
  const dir = process.env['PROGRAMME_SCREENS']
  test.skip(dir === undefined, 'PROGRAMME_SCREENS is not set')
  test('every programme page at 1440 and 390', async ({ browser }) => {
    test.setTimeout(180_000)
    const scale = Number(process.env['PROGRAMME_SCREENS_SCALE'] ?? '2')
    const routes: Array<[string, string]> = [
      ['risk', '/console/risk'],
      ['risk-versions-2', '/console/risk/versions/2'],
      ['policies', '/console/policies'],
      ['policies-topic', '/console/policies/training'],
      ['training', '/console/training'],
      ['training-course', `/console/training/${state.courseId ?? 'course-none'}`],
    ]
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: scale })
      const page = await context.newPage()
      await signInAs(page, 'officer')
      for (const [name, route] of routes) {
        await page.goto(route)
        await streamed(page)
        await expect(heading(page)).toBeVisible()
        await page.waitForLoadState('networkidle')
        /* The dev server's own badge is not part of the page. */
        await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
        const file = `${dir}/${name}-${width}.png`
        await page.screenshot({ path: file, fullPage: true })
        /* Each file stays under 1.5 MB (brief 6.12 screens, docs/screens/README.md): a page too tall for that is saved as the window, a key screen (layout polish pass; the risk assessment builder at scale 2 was 1.8 and 2.0 MB). */
        if (fs.statSync(file).size >= 1.5 * 1024 * 1024) await page.screenshot({ path: file })
        expect(fs.statSync(file).size, file).toBeLessThan(1.5 * 1024 * 1024)
      }
      await context.close()
    }
  })
})
