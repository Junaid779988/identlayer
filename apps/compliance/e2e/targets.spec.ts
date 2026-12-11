/**
 * Touch targets of the small buttons (brief 6.11, --site-target): every
 * Button and IconButton of size sm is drawn 32px and takes touches on an
 * area at least 44px tall (44 by 44 for an icon button), on every screen
 * that uses one, at 390 and 1440. The area must reach the button itself: a
 * neighbour, a sticky bar or a clipping parent that takes the touch at its
 * edge fails the check.
 *
 * It runs on the operator queue's server (e2e/operator.spec.ts):
 *
 *   E2E_PORT=3282 E2E_DATA_NAME=operator-e2e NEXT_DIST_DIR=.next-operator \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_OPERATOR_DEMO=1 IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1 node_modules/.bin/next start -p 3282' \
 *   node_modules/.bin/playwright test --project=targets
 *
 * /auth/second-factor is covered with the test-only local second factor
 * (`IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1` on `next start`, as e2e/m6.spec.ts):
 * an account made on /sign-up starts at aal1 and lands there. Without the
 * switch that test skips itself, saying so. The demo personas stay at aal2,
 * so every other screen here reads the same with it on.
 */
import { expect, test, type Page } from '@playwright/test'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { signInAs, streamed, type PersonaId } from './helpers'

const TARGET = 44

interface Problem {
  label: string
  problem: string
}

/** Every visible sm button on the page: drawn 32px, a hit area of at least 44, and the area answers as the button at its edges. */
async function smallTargets(page: Page): Promise<{ count: number; problems: Problem[] }> {
  return page.evaluate((target) => {
    const problems: { label: string; problem: string }[] = []
    let count = 0
    for (const el of document.querySelectorAll<HTMLElement>('[data-size="sm"]')) {
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || el.getClientRects().length === 0) continue
      if (el.closest('[hidden], [aria-hidden="true"], [inert]') !== null) continue
      count += 1
      el.scrollIntoView({ block: 'center', inline: 'center' })
      const label = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`
      const box = el.getBoundingClientRect()
      if (Math.round(box.height) !== 32) problems.push({ label, problem: `drawn ${box.height}px tall, not 32` })
      const after = getComputedStyle(el, '::after')
      const areaHeight = parseFloat(after.height)
      const areaWidth = after.width === 'auto' ? box.width : parseFloat(after.width)
      if (after.position !== 'absolute' || !(areaHeight >= target)) problems.push({ label, problem: `touch area ${after.height} tall` })
      /* At least 44 wide too, for a short label as for an icon (brief 6.11: 44 by 44). */
      if (!(areaWidth >= target)) problems.push({ label, problem: `touch area ${after.width} wide` })
      /* The points just inside the top and bottom of the 44px area, and its middle, must reach this button. */
      const midX = box.left + box.width / 2
      const midY = box.top + box.height / 2
      const half = target / 2 - 1
      for (const [name, y] of [['top', midY - half], ['middle', midY], ['bottom', midY + half]] as const) {
        const hit = document.elementFromPoint(midX, y)
        if (hit === null || !(hit === el || el.contains(hit))) {
          const by = hit === null ? 'nothing' : `${hit.tagName.toLowerCase()}.${String(hit.className).split(' ').slice(0, 3).join('.')}`
          problems.push({ label, problem: `the ${name} of its area is taken by ${by}` })
        }
      }
    }
    window.scrollTo(0, 0)
    return { count, problems }
  }, TARGET)
}

interface Screen {
  path: string
  persona?: PersonaId
  /** Before the check: open something that holds the small buttons (the menu at 390). */
  open?: (page: Page) => Promise<void>
  /** At least this many sm buttons are on the screen, so a screen that loses them fails rather than passing empty. */
  min: number
}

const openMenu = async (page: Page) => {
  const menu = page.getByRole('button', { name: /open menu|menu/i }).first()
  if (await menu.isVisible()) {
    await menu.click()
    await expect(page.getByRole('dialog')).toBeVisible()
  }
}

/** Every screen that draws a small button. The rail's search and sign out are on every signed-in screen. */
const SCREENS: Screen[] = [
  { path: '/sign-in', min: 3 },
  { path: '/sign-up', min: 1 },
  { path: '/design', min: 2 },
  { path: '/app', persona: 'owner', open: openMenu, min: 2 },
  { path: '/app/settings/api', persona: 'owner', open: openMenu, min: 2 },
  { path: '/admin/emergency', persona: 'platform-admin', open: openMenu, min: 3 },
  { path: '/admin/operator', persona: 'platform-admin', open: openMenu, min: 2 },
  { path: '/admin/approvals', persona: 'platform-admin', open: openMenu, min: 2 },
  { path: '/console/risk', persona: 'officer', open: openMenu, min: 2 },
  { path: '/console/monitoring', persona: 'officer', open: openMenu, min: 2 },
  { path: '/desk', persona: 'managed-officer', open: openMenu, min: 2 },
  { path: '/developer', persona: 'developer-owner', open: openMenu, min: 2 },
  { path: '/dealer/officer/suppliers', persona: 'dealer-officer', open: openMenu, min: 2 },
  { path: '/provider/officer', persona: 'csp-officer', open: openMenu, min: 2 },
  /* The framed page outside a surface (the 400 for an address that cannot be read; the root 404 has the same frame), with its sign out. */
  { path: '/address-not-readable', persona: 'owner', min: 1 },
]

for (const width of [390, 1440] as const) {
  test.describe(`small buttons at ${width}`, () => {
    for (const screen of SCREENS) {
      test(`${screen.path}${screen.persona !== undefined ? ` as ${screen.persona}` : ''}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        if (screen.persona !== undefined) await signInAs(page, screen.persona)
        await page.goto(screen.path)
        await streamed(page)
        const before = await smallTargets(page)
        let { count, problems } = before
        if (screen.open !== undefined && width === 390) {
          await screen.open(page)
          const inMenu = await smallTargets(page)
          count = Math.max(count, inMenu.count)
          problems = [...problems, ...inMenu.problems]
        }
        expect(count, `${screen.path} at ${width} draws small buttons`).toBeGreaterThanOrEqual(width === 390 && screen.open !== undefined ? 1 : screen.min)
        expect(problems, `${screen.path} at ${width}`).toEqual([])
      })
    }
  })
}

test('the revoke button of an API key, at 390 and 1440', async ({ page }) => {
  await signInAs(page, 'owner')
  await page.goto('/app/settings/api')
  await streamed(page)
  const disclosure = page.getByTestId('create-key-disclosure')
  if (!(await disclosure.evaluate((node) => (node as HTMLDetailsElement).open))) await disclosure.locator('summary').click()
  const form = page.getByTestId('create-key')
  await form.getByLabel('Name').fill('Demo targets key')
  await form.getByRole('checkbox', { name: /deals.read/ }).check()
  await form.getByRole('button', { name: 'Make key' }).click()
  await page.getByTestId('new-key').getByRole('button', { name: 'I have copied it' }).click()
  await expect(page.getByTestId('new-key')).toHaveCount(0)
  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: 900 })
    await page.reload()
    await streamed(page)
    await expect(page.getByTestId('revoke-key').first()).toBeVisible()
    const { count, problems } = await smallTargets(page)
    expect(count, `API settings at ${width}`).toBeGreaterThanOrEqual(1)
    expect(problems, `API settings at ${width}`).toEqual([])
  }
})

/*
 * "Send again" on a webhook delivery (cleanup pass): a small button that shows
 * only once an endpoint has a delivery, so the screen list above never meets
 * it. The owner adds an endpoint pointing at a receiver in this test, makes a
 * key that can start deals, and starts one through the public API, as
 * e2e/api.spec.ts does; the deal's webhook is the delivery.
 */
test('the send again button of a webhook delivery, at 390 and 1440', async ({ page, request }) => {
  const receiver = http.createServer((incoming, response) => {
    incoming.resume()
    incoming.on('end', () => response.writeHead(204).end())
  })
  await new Promise<void>((resolve) => receiver.listen(0, '127.0.0.1', resolve))
  try {
    await signInAs(page, 'owner')
    await page.goto('/app/settings/api')
    await streamed(page)
    const keys = page.getByTestId('create-key-disclosure')
    if (!(await keys.evaluate((node) => (node as HTMLDetailsElement).open))) await keys.locator('summary').click()
    const keyForm = page.getByTestId('create-key')
    await keyForm.getByLabel('Name').fill('Demo targets deals key')
    await keyForm.getByRole('checkbox', { name: /deals.write/ }).check()
    await keyForm.getByRole('button', { name: 'Make key' }).click()
    const value = page.getByTestId('new-key-value')
    await expect(value).toHaveValue(/^il_test_/)
    const key = await value.inputValue()
    await page.getByTestId('new-key').getByRole('button', { name: 'I have copied it' }).click()
    await expect(page.getByTestId('new-key')).toHaveCount(0)

    const endpoints = page.getByTestId('create-endpoint-disclosure')
    if (!(await endpoints.evaluate((node) => (node as HTMLDetailsElement).open))) await endpoints.locator('summary').click()
    const endpointForm = page.getByTestId('create-endpoint')
    await endpointForm.getByLabel('Address').fill(`http://127.0.0.1:${String((receiver.address() as AddressInfo).port)}/hooks`)
    await endpointForm.getByRole('button', { name: 'Add endpoint' }).click()
    await expect(page.getByTestId('new-secret-value')).toHaveValue(/^whsec_/)
    await page.getByTestId('new-secret').getByRole('button', { name: 'I have copied it' }).click()

    const started = await request.post('/api/v1/deals', {
      headers: { authorization: `Bearer ${key}`, 'idempotency-key': `targets-redeliver-${Date.now()}` },
      data: { type: 'purchase', emirate: 'Dubai', community: 'Demo Targets', unit: '1', tenure: 'freehold' },
    })
    expect(started.status()).toBe(201)

    for (const width of [390, 1440] as const) {
      await page.setViewportSize({ width, height: 900 })
      await expect
        .poll(async () => {
          await page.reload()
          await streamed(page)
          return page.getByTestId('redeliver').count()
        })
        .toBeGreaterThanOrEqual(1)
      await expect(page.getByTestId('redeliver').first()).toBeVisible()
      await expect(page.getByTestId('redeliver').first()).toHaveAttribute('data-size', 'sm')
      const { count, problems } = await smallTargets(page)
      const redeliver = await page.getByTestId('redeliver').count()
      expect(count, `API settings with a delivery at ${width}`).toBeGreaterThanOrEqual(redeliver)
      expect(problems, `API settings with a delivery at ${width}`).toEqual([])
    }
  } finally {
    await new Promise<void>((resolve) => receiver.close(() => resolve()))
  }
})

test('a small button on a coarse pointer keeps its 32px look and its 44px area', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  await page.goto('/sign-in')
  await streamed(page)
  const { count, problems } = await smallTargets(page)
  expect(count).toBeGreaterThanOrEqual(3)
  expect(problems).toEqual([])
  /* A tap 5px above the drawn edge of a persona button still signs that persona in. */
  const button = page.locator('button[data-persona="officer"]')
  await button.scrollIntoViewIfNeeded()
  const box = await button.boundingBox()
  if (box === null) throw new Error('expected the officer button')
  await page.touchscreen.tap(box.x + box.width / 2, box.y - 5)
  await page.waitForURL((url) => url.pathname === '/console')
  await context.close()
})

test('the second factor screen, before and after "Set up", at 390 and 1440', async ({ page }) => {
  for (const width of [390, 1440] as const) {
    await page.context().clearCookies()
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/sign-up')
    await streamed(page)
    const signUp = page.getByTestId('sign-up-form')
    await signUp.getByLabel('Your name').fill(`Demo Targets Owner ${width}`)
    await signUp.getByLabel('Work email').fill(`targets-${width}-${Date.now()}@targets.demo`)
    await signUp.getByLabel('Brokerage name').fill(`Demo Targets Homes ${width}`)
    await signUp.getByRole('button', { name: 'Create organisation' }).click()
    await page.waitForURL((url) => url.pathname === '/auth/second-factor' || url.pathname.startsWith('/onboarding'))
    test.skip(new URL(page.url()).pathname !== '/auth/second-factor', 'the server runs without IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1; see the top of this file')
    await streamed(page)
    await expect(page.getByTestId('second-factor')).toHaveAttribute('data-step', 'enrol')
    const before = await smallTargets(page)
    expect(before.count, `second factor at ${width}`).toBeGreaterThanOrEqual(1)
    expect(before.problems, `second factor at ${width}`).toEqual([])
    /* After "Set up": the secret, the code field and "Confirm code" above the small sign out. */
    await page.getByTestId('second-factor-start').click()
    await expect(page.getByTestId('second-factor-secret')).toBeVisible()
    const after = await smallTargets(page)
    expect(after.count, `second factor set up at ${width}`).toBeGreaterThanOrEqual(1)
    expect(after.problems, `second factor set up at ${width}`).toEqual([])
  }
})
