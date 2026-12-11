/**
 * The operator queue (/admin/operator), through the running app: the
 * clean-ups the app could not finish after a failed step, for the platform
 * team. A platform admin sees each task and how many times the app tried it,
 * and records it as done: a new entry on the platform's record, never a
 * change to the task. Nobody outside the platform team reaches the page.
 *
 * It runs on its own server, port and data directory, with the operator
 * queue demo seed (two tasks) and the desk demo seed:
 *
 *   NEXT_DIST_DIR=.next-operator node_modules/.bin/next build
 *   E2E_PORT=3282 E2E_DATA_NAME=operator-e2e NEXT_DIST_DIR=.next-operator \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_OPERATOR_DEMO=1 IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3282' \
 *   node_modules/.bin/playwright test --project=operator
 *
 * The same server runs e2e/targets.spec.ts (--project=targets).
 *
 * The same seed stores one officer approval letter no approval names, for
 * /admin/unclaimed-documents (shares leftovers pass); `UNCLAIMED_SHOTS=<dir>`
 * writes that page at 390 and 1440, scale 2, kept in `docs/screens/account`
 * (`screens/account`).
 */
import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { holdsDesktopLayout, signInAs, streamed, type PersonaId } from './helpers'

test.describe.configure({ mode: 'serial' })

test('the platform admin sees each task with its tries, and records one as done', async ({ page }) => {
  await signInAs(page, 'platform-admin')
  await page.getByRole('link', { name: 'Operator queue' }).first().click()
  await page.waitForURL('**/admin/operator')
  await streamed(page)
  await expect(page.locator('#main-content h1')).toHaveText('Operator queue')
  await expect(page.locator('#main-content')).toContainText('2 tasks waiting')

  const waiting = page.getByTestId('operator-waiting').locator(':scope > li')
  await expect(waiting).toHaveCount(2)
  const account = waiting.and(page.locator('[data-kind="remove_account"]'))
  await expect(account).toContainText('Remove an account')
  await expect(account.getByTestId('task-tries')).toHaveText('Tried 3 times by the app')
  await expect(account.getByTestId('task-organisations')).toHaveText('Belongs to no organisation')
  const membership = waiting.and(page.locator('[data-kind="remove_membership"]'))
  await expect(membership.getByTestId('task-tries')).toHaveText('Not tried by the app')
  await expect(membership.getByTestId('task-organisations')).toHaveText('Belongs to: Demo Estates')
  /* The demo person is an agent at Demo Estates, not an officer without an approval: the page says so rather than send the operator to take out a membership that stands. */
  await expect(membership.getByTestId('task-take-out-of')).toHaveText('They are officer without an approval nowhere now. Check before you take anything out.')
  await expect(account.getByTestId('task-take-out-of')).toHaveCount(0)
  const taskId = await account.getAttribute('data-task')
  expect(taskId).toMatch(/^[0-9a-f-]{36}$/)

  /* Record as done asks first, then adds the entry. */
  await account.getByTestId('mark-task-done').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Record this task as done?')
  await dialog.getByRole('button', { name: 'Record as done' }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  await streamed(page)
  await expect(page.locator('#main-content')).toContainText('One task waiting')
  const done = page.getByTestId('operator-done').locator(`[data-task="${taskId}"]`)
  await expect(done.getByTestId('task-done')).toContainText('Recorded as done')
  await expect(done.getByTestId('task-done')).toContainText('Adam Demo')
  /* The task itself is still on the page as it was recorded. */
  await expect(done.getByTestId('task-tries')).toHaveText('Tried 3 times by the app')
  await expect(done.getByTestId('mark-task-done')).toHaveCount(0)
  await expect(page.getByTestId('operator-waiting').locator(':scope > li')).toHaveCount(1)
})

test('nobody outside the platform team reaches the queue or sees a task', async ({ page }) => {
  for (const persona of ['owner', 'officer', 'agent', 'viewer', 'managed-officer', 'developer-owner'] as PersonaId[]) {
    await page.context().clearCookies()
    await signInAs(page, persona)
    const response = await page.goto('/admin/operator')
    await streamed(page)
    expect(response?.status(), persona).toBeLessThan(500)
    const html = await page.content()
    expect(html, persona).not.toContain('Remove an account')
    expect(html, persona).not.toContain('user-demo-left-after-sign-up')
    expect(html, persona).not.toContain('Tried 3 times')
  }
})

for (const width of [390, 1440] as const) {
  test(`the queue holds its layout at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await signInAs(page, 'platform-admin')
    await page.goto('/admin/operator')
    await streamed(page)
    await expect(page.locator('#main-content h1')).toHaveText('Operator queue')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    if (width === 1440) await holdsDesktopLayout(page)
    /* One action per waiting task, and it is a quiet secondary button, not a second primary. */
    const actions = page.getByTestId('mark-task-done')
    await expect(actions).toHaveCount(1)
    await expect(actions).toHaveAttribute('data-variant', 'secondary')
    if (process.env['OPERATOR_SHOTS'] !== undefined) {
      await page.screenshot({ path: `${process.env['OPERATOR_SHOTS']}/admin-operator-${width}.png`, fullPage: true })
    }
  })
}

/*
 * Stored officer approval documents no approval names (/admin/unclaimed-documents;
 * shares leftovers pass, 11 December 2026; question 369). The operator demo
 * seed stores one letter at Demo Estates that no approval names. Its file is
 * dated four days back here, so the page shows an age.
 */
function ageTheSeededLetter(): void {
  const officerDir = path.join(E2E_DATA_DIR, 'uploads', 'uploads')
  const days = 4
  const when = new Date(Date.now() - days * 24 * 60 * 60 * 1000 - 60 * 60 * 1000)
  for (const org of fs.existsSync(officerDir) ? fs.readdirSync(officerDir) : []) {
    const dir = path.join(officerDir, org, 'officer')
    if (!fs.existsSync(dir)) continue
    for (const file of fs.readdirSync(dir)) fs.utimesSync(path.join(dir, file), when, when)
  }
}

test('the platform admin sees the stored officer approval letter no approval names, with its age, and nothing to act on', async ({ page }) => {
  ageTheSeededLetter()
  await signInAs(page, 'platform-admin')
  await page.getByRole('link', { name: 'Unclaimed documents' }).first().click()
  await page.waitForURL('**/admin/unclaimed-documents')
  await streamed(page)
  await expect(page.locator('#main-content h1')).toHaveText('Unclaimed documents')
  await expect(page.locator('#main-content')).toContainText('One document no approval names')
  const items = page.getByTestId('unclaimed-documents').locator(':scope > li')
  await expect(items).toHaveCount(1)
  await expect(items.getByTestId('unclaimed-organisation')).toHaveText('Demo Estates')
  await expect(items.getByTestId('unclaimed-file')).toHaveText(/^[0-9a-f]{64}\.pdf$/)
  await expect(items.getByTestId('unclaimed-age')).toHaveText('Stored 4 days ago')
  /* Read-only: no button, no link to the document. */
  await expect(page.locator('#main-content').getByRole('button')).toHaveCount(0)
  await expect(items.getByRole('link')).toHaveCount(0)
})

test('nobody outside the platform team reaches the unclaimed documents', async ({ page }) => {
  for (const persona of ['owner', 'officer', 'agent', 'viewer', 'managed-officer', 'developer-owner'] as PersonaId[]) {
    await page.context().clearCookies()
    await signInAs(page, persona)
    const response = await page.goto('/admin/unclaimed-documents')
    await streamed(page)
    expect(response?.status(), persona).toBeLessThan(500)
    const html = await page.content()
    expect(html, persona).not.toContain('One document no approval names')
    expect(html, persona).not.toMatch(/officer\/[0-9a-f]{64}\.pdf/)
  }
})

for (const width of [390, 1440] as const) {
  test.describe(`the unclaimed documents at ${width}`, () => {
    test.use({ deviceScaleFactor: 2 })
    test('hold their layout', async ({ page }) => {
      ageTheSeededLetter()
      await page.setViewportSize({ width, height: 900 })
      await signInAs(page, 'platform-admin')
      await page.goto('/admin/unclaimed-documents')
      await streamed(page)
      await expect(page.getByTestId('unclaimed-documents').locator(':scope > li')).toHaveCount(1)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow).toBeLessThanOrEqual(0)
      if (width === 1440) await holdsDesktopLayout(page)
      if (process.env['UNCLAIMED_SHOTS'] !== undefined) {
        await page.screenshot({ path: path.join(process.env['UNCLAIMED_SHOTS'], `admin-unclaimed-documents-${width}.png`), fullPage: true })
      }
    })
  })
}
