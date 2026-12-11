/**
 * Brief 6.5, measured on the drawn page (screens pass, 11 December 2026).
 *
 * `src/test/spacing.test.ts` reads the class names in the source. This spec
 * reads the boxes the browser draws, at 390 and 1440, on the surfaces the
 * surfaces pass moved to brief 6.5 that no browser test measured: sign-up, the
 * invitation page (open and closed), every onboarding step, the buyer link and
 * every marketing page. Brief 6.5, "Space and layout":
 *
 * - "Page padding: 48 on desktop, 32 on tablet, 20 on mobile": at 390 the
 *   content starts 20 from each edge of the window; at 1440 at least 48, and
 *   the column that holds the page (sign-up, invitation, onboarding) is padded
 *   48 exactly. The buyer link is a 560 column, centred from tablet width up.
 * - "Spacing rules: 64 between page sections (96 on marketing pages); 24
 *   between cards; 28 to 32 inside index and summary cards": the distance
 *   between the boxes of two sections that follow each other on a page root,
 *   and between two cards of a list, side by side or stacked; the padding
 *   inside every index and summary card on the page.
 * - "a 12-column grid with 24px gutters": the marketing grid at 1440.
 *
 * What it does not hold, on purpose, each in docs/STATUS.md:
 * - The buyer link's sheet and its screens keep 32 between their parts
 *   (question 271); measured here as 32, so the departure stays what it says.
 * - The marketing site's grid under 760 px has 16 px gutters and its content
 *   runs to 1344 px (`docs/site/v2/DIRECTION.md` section 4, question 288);
 *   only the 1440 gutter is measured.
 * - A section's heading to its content and gaps inside a card are not page
 *   sections and are not measured, as in `spacing.test.ts`.
 *
 * The old values (timing pass, 11 December 2026): every padding the screens
 * pass fixed is put back on the drawn page as an inline style, from
 * `src/test/screens-pass-old-values.ts` (held to `git show d434fce^` by its
 * unit test), and the same measure that passes on the page as built must
 * fail on it, then pass again once it is taken off (`oldFails`). The auth
 * column's 64 at 1440 and 768, onboarding's 48 at 768, the link column's 24
 * at 390, the identity panel's 24 and the guides list's and legal body's 128
 * at 1440. Onboarding's old 48 at 1440 is the brief's 48 too, so it is not
 * a departure there.
 *
 * Chromium only: the Playwright installed here has no WebKit or Firefox
 * (`/opt/pw-browsers`), see docs/STATUS.md.
 *
 * It runs on its own server, port and data directory, with the link fixtures:
 *
 *   NEXT_DIST_DIR=.next-screens node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/link-e2e-fixtures.ts && IDENTLAYER_TEST_ERROR_PAGES=1 node_modules/.bin/next start -p 3384'
 *   E2E_PORT=3384 E2E_DATA_NAME=screens-measured NEXT_DIST_DIR=.next-screens E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=measured-spacing
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { SCREENS_PASS_OLD_PADDING, type OldPadding } from '../src/test/screens-pass-old-values'
import { signInAs, streamed } from './helpers'

test.describe.configure({ mode: 'serial' })
test.setTimeout(240_000)

const WIDTHS = [390, 1440] as const
type Width = (typeof WIDTHS)[number]
/* Brief 6.5. */
const SECTION = 64
const MARKETING_SECTION = 96
const CARD_GAP = 24
const GUTTER = 24
const PAD = { 390: 20, 1440: 48 } as const
/* Question 271: the buyer link's sheet and screens keep 32 between their parts. */
const LINK_PARTS = 32
const PDF = Buffer.from('%PDF-1.4\n% Demo document for the spacing measure. This file is synthetic.\n')

async function open(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'networkidle' })
  await streamed(page)
}

async function contextAt(browser: Browser, width: Width, ip: string) {
  const context = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: width === 390,
    locale: 'en-AE',
    timezoneId: 'Asia/Dubai',
    extraHTTPHeaders: { 'x-real-ip': ip },
  })
  return { context, page: await context.newPage() }
}

/**
 * The gaps between the boxes of an element's drawn children, in order: the
 * distance from one child's bottom to the next one's top when they are
 * stacked, or from one's end to the next one's start when they sit side by
 * side. Children not drawn (display none, no size, taken out of the flow) are
 * skipped. Rounded to the CSS pixel.
 */
function childGaps(locator: Locator): Promise<number[]> {
  return locator.evaluate((element) => {
    const drawn = [...element.children].filter((child) => {
      const style = getComputedStyle(child)
      const box = child.getBoundingClientRect()
      return style.display !== 'none' && style.position !== 'absolute' && style.position !== 'fixed' && box.width > 0 && box.height > 0
    })
    const gaps: number[] = []
    for (let i = 1; i < drawn.length; i += 1) {
      const a = (drawn[i - 1] as Element).getBoundingClientRect()
      const b = (drawn[i] as Element).getBoundingClientRect()
      if (b.top >= a.bottom - 0.5) gaps.push(Math.round(b.top - a.bottom))
      else if (b.left >= a.right - 0.5) gaps.push(Math.round(b.left - a.right))
      else gaps.push(-1)
    }
    return gaps
  })
}

async function gapsAre(locator: Locator, expected: number, where: string, atLeast = 1): Promise<void> {
  await expect(locator, where).toBeVisible()
  const gaps = await childGaps(locator)
  expect(gaps.length, `${where}: at least ${String(atLeast)} gap to measure`).toBeGreaterThanOrEqual(atLeast)
  expect(gaps, where).toEqual(gaps.map(() => expected))
}

/** The page root: the element that holds the page's h1 header (or the h1 itself) as one of its sections. */
const rootOf = (page: Page): Locator => page.locator('#main-content :is(header:has(h1), h1)').first().locator('xpath=..')

/** Where the content starts and ends against the window, and against the column (`main`) that holds it. */
async function edges(page: Page, content: Locator) {
  return content.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const main = (element.closest('main') ?? document.body).getBoundingClientRect()
    return { start: Math.round(box.left), end: Math.round(document.documentElement.clientWidth - box.right), inMain: Math.round(box.left - main.left), inMainEnd: Math.round(main.right - box.right) }
  })
}

/** Brief 6.5 page padding: 20 from each edge at 390; at 1440 at least 48, and 48 inside the page's own column when `column` is set. What is off, in words; none when it holds. */
async function paddingOff(page: Page, content: Locator, width: Width, column: boolean): Promise<string[]> {
  const at = await edges(page, content)
  if (width === 390) return at.start === PAD[390] && at.end === PAD[390] ? [] : [`page padding at 390 is ${String(at.start)} and ${String(at.end)}, not ${String(PAD[390])}`]
  const off: string[] = []
  if (at.start < PAD[1440] || at.end < PAD[1440]) off.push(`page padding at 1440 is ${String(at.start)} and ${String(at.end)}, under ${String(PAD[1440])}`)
  if (column) {
    const padding = await content.evaluate((element) => {
      const style = getComputedStyle(element.closest('main') as Element)
      return [style.paddingInlineStart, style.paddingInlineEnd]
    })
    const want = `${String(PAD[1440])}px`
    if (padding[0] !== want || padding[1] !== want) off.push(`the column's padding at 1440 is ${padding.join(' and ')}, not ${want}`)
  }
  return off
}

async function padded(page: Page, content: Locator, width: Width, where: string, column: boolean): Promise<void> {
  await expect(content, where).toBeVisible()
  expect(await paddingOff(page, content, width, column), `${where}: page padding`).toEqual([])
}

/** The inline padding of a column itself, against `px` (the tablet's 32). */
async function columnPaddingOff(content: Locator, px: number): Promise<string[]> {
  const padding = await content.evaluate((element) => {
    const style = getComputedStyle(element)
    return [style.paddingInlineStart, style.paddingInlineEnd]
  })
  const want = `${String(px)}px`
  return padding[0] === want && padding[1] === want ? [] : [`the column's padding is ${padding.join(' and ')}, not ${want}`]
}

/**
 * The screens pass's fixes against their old values (timing pass): the
 * measure passes on the page as built; with the old value put back on
 * `target` as an inline style (and the browser seen to draw it) the same
 * measure fails; with it taken off again it passes.
 */
async function oldFails(target: Locator, old: OldPadding, measure: () => Promise<string[]>, where: string): Promise<void> {
  await expect(target, where).toBeVisible()
  expect(await measure(), `${where}: as built`).toEqual([])
  const drawn = await target.evaluate(
    (element, { style, keys }) => {
      for (const [property, value] of Object.entries(style)) (element as HTMLElement).style.setProperty(property, value)
      const computed = getComputedStyle(element) as unknown as Record<string, string>
      return Object.fromEntries(keys.map((key) => [key, computed[key] ?? '']))
    },
    { style: old.style as Record<string, string>, keys: Object.keys(old.computed) },
  )
  expect(drawn, `${where}: the old value is drawn (${old.file})`).toEqual(old.computed)
  const withOld = await measure()
  await target.evaluate((element, properties) => {
    for (const property of properties) (element as HTMLElement).style.removeProperty(property)
  }, Object.keys(old.style))
  expect(withOld.length, `${where}: the measure must fail on the old value from ${old.file} ("${old.before.split('\n').join(' ')}")`).toBeGreaterThan(0)
  expect(await measure(), `${where}: as built again`).toEqual([])
}

/** Brief 6.5 "28 to 32 inside index and summary cards", on every drawn index and summary card of the page (a table's scroll frame is not a card). */
async function cardPaddingOff(page: Page): Promise<Array<{ name: string; sides: number[] }>> {
  return page.locator('main').first().evaluate((main) =>
    [...main.querySelectorAll('.rounded-index, .rounded-summary')]
      .filter((card) => card.getBoundingClientRect().height > 0 && card.querySelector(':scope > table') === null)
      .map((card) => {
        const style = getComputedStyle(card)
        const sides = [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map((value) => Math.round(parseFloat(value)))
        return { name: card.getAttribute('data-testid') ?? card.className.slice(0, 60), sides }
      })
      .filter((card) => card.sides.some((side) => side < 28 || side > 32)),
  )
}

async function cardPadding(page: Page, where: string): Promise<void> {
  expect(await cardPaddingOff(page), `${where}: index and summary cards padded 28 to 32`).toEqual([])
}

function outboxLink(to: string): string {
  const outbox = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'outbox.json'), 'utf8')) as Array<{ to: string | string[]; text?: string }>
  const mail = outbox.filter((item) => (Array.isArray(item.to) ? item.to : [item.to]).includes(to)).at(-1)
  const found = /\/invite\/([A-Za-z0-9_-]{43})/.exec(mail?.text ?? '')
  if (found === null) throw new Error(`No invitation link was sent to ${to}`)
  return `/invite/${found[1]}`
}

interface LinkFixtures {
  parties: Record<'screens390' | 'screens1440', { partyId: string; name: string; token: string }>
}

test('sign-up: sections 64 apart and page padding, at 390 and 1440', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width, `198.51.100.${String(width === 390 ? 120 : 121)}`)
    await open(page, '/sign-up')
    await expect(page.getByTestId('sign-up-form')).toBeVisible()
    const root = rootOf(page)
    await gapsAre(root, SECTION, `sign-up root at ${String(width)}`, 2)
    await padded(page, root, width, `sign-up at ${String(width)}`, true)
    /* The auth layout's own column: the brand (on a phone only) above the task, 64 apart. */
    if (width === 390) await gapsAre(page.locator('#main-content'), SECTION, 'auth column at 390')
    await cardPadding(page, `sign-up at ${String(width)}`)
    /* The auth column was 64 from tablet width up before the screens pass. */
    if (width === 1440) await oldFails(page.locator('#main-content'), SCREENS_PASS_OLD_PADDING.auth, () => paddingOff(page, root, width, true), 'sign-up at 1440, old padding')
    await context.close()
  }
})

/*
 * Leftovers pass (11 December 2026): brief 6.5's "32 on tablet" was measured
 * nowhere. At 768 the sign-up column and every onboarding step (in the
 * onboarding test) are padded 32 inside, and the buyer link's column keeps
 * at least 32 from each window edge.
 */
test('page padding on a tablet: 32 at 768 on sign-up and the buyer link (each onboarding step in its own test)', async ({ browser }) => {
  const TABLET = 768
  const context = await browser.newContext({ viewport: { width: TABLET, height: 1024 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai', extraHTTPHeaders: { 'x-real-ip': '198.51.100.130' } })
  const page = await context.newPage()
  const column = async (content: Locator, where: string): Promise<void> => {
    await expect(content, where).toBeVisible()
    /* The column's own padding: from 768 the auth column shares the row with a panel on its end side, so its box meets that panel. */
    const padding = await content.evaluate((element) => {
      const style = getComputedStyle(element)
      return [style.paddingInlineStart, style.paddingInlineEnd]
    })
    expect(padding, `${where}: the column's padding at ${String(TABLET)}`).toEqual(['32px', '32px'])
  }
  await open(page, '/sign-up')
  await column(page.locator('#main-content'), 'sign-up at 768')
  await oldFails(page.locator('#main-content'), SCREENS_PASS_OLD_PADDING.auth, () => columnPaddingOff(page.locator('#main-content'), 32), 'sign-up at 768, old padding')
  const fixtures = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'link-fixtures.json'), 'utf8')) as LinkFixtures
  await open(page, `/l/${fixtures.parties.screens390.token}`)
  const flow = page.getByTestId('link-flow')
  await expect(flow).toHaveAttribute('data-ready', 'true')
  const at = await edges(page, flow)
  expect(at.start, 'buyer link at 768').toBeGreaterThanOrEqual(32)
  expect(at.end, 'buyer link at 768').toBeGreaterThanOrEqual(32)
  await context.close()
})

/**
 * Review of the timing pass: the link's own error page was padded 24 (px-6) before the screens pass, like the
 * link's column, and nothing measured it. At 390 its column is padded 20 from each edge, and the old 24 put back
 * fails. The failure is armed by a file in the data directory, read only with IDENTLAYER_TEST_ERROR_PAGES=1 on
 * `next start` (src/server/test-failure.ts), so this spec's server command sets it.
 */
test("the link's error page: page padding 20 at 390, and the old 24 fails", async ({ browser }) => {
  const { context, page } = await contextAt(browser, 390, '198.51.100.132')
  const fixtures = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'link-fixtures.json'), 'utf8')) as LinkFixtures
  const armed = path.join(E2E_DATA_DIR, 'test-fail-link')
  fs.writeFileSync(armed, 'measured spacing')
  try {
    await open(page, `/l/${fixtures.parties.screens390.token}`)
    const error = page.getByTestId('link-error')
    await expect(error, 'the link error page is drawn (IDENTLAYER_TEST_ERROR_PAGES=1 on next start)').toBeVisible()
    expect(await columnPaddingOff(error, PAD[390]), "the link error page's padding at 390").toEqual([])
    await oldFails(error, SCREENS_PASS_OLD_PADDING.linkError, () => columnPaddingOff(error, PAD[390]), 'link error page at 390, old padding')
  } finally {
    fs.rmSync(armed, { force: true })
  }
  await context.close()
})

test('the invitation page, open and closed: sections 64 apart and page padding, at 390 and 1440', async ({ browser }) => {
  const owner = await contextAt(browser, 1440, '198.51.100.122')
  await signInAs(owner.page, 'owner')
  await open(owner.page, '/app/team')
  const email = `demo.measure.${String(Date.now())}@example.com`
  const form = owner.page.getByTestId('invite').filter({ visible: true })
  await form.getByLabel('Email address').fill(email)
  await form.getByLabel('Agent', { exact: true }).check()
  await owner.page.getByRole('button', { name: 'Send invitation' }).click()
  await expect(owner.page.getByText('Invitation sent').first()).toBeVisible()
  await owner.context.close()
  const link = outboxLink(email)

  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width, `198.51.100.${String(width === 390 ? 123 : 124)}`)
    await open(page, link)
    const invite = page.getByTestId('invite-page')
    await gapsAre(invite, SECTION, `invitation at ${String(width)}`, 1)
    await padded(page, invite, width, `invitation at ${String(width)}`, true)
    await cardPadding(page, `invitation at ${String(width)}`)

    await open(page, '/invite/not-a-token')
    const closed = page.getByTestId('invite-closed')
    await expect(closed).toHaveAttribute('data-state', 'not_found')
    await gapsAre(closed, SECTION, `closed invitation at ${String(width)}`, 2)
    await padded(page, closed, width, `closed invitation at ${String(width)}`, true)
    await context.close()
  }
})

test('onboarding, every step: sections 64 apart, cards 24 apart, card padding and page padding, at 390 and 1440', async ({ browser }) => {
  const { context, page } = await contextAt(browser, 390, '198.51.100.125')
  const stamp = String(Date.now())

  /** Measures the step open now at both widths, then puts the phone width back. */
  const measure = async (step: string) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      const root = page.locator(`#main-content [data-step="${step}"]`)
      await gapsAre(root, SECTION, `onboarding ${step} root at ${String(width)}`, 2)
      await padded(page, root, width, `onboarding ${step} at ${String(width)}`, true)
      await cardPadding(page, `onboarding ${step} at ${String(width)}`)
    }
    /* Leftovers pass: brief 6.5's 32 on a tablet, inside the onboarding column. */
    await page.setViewportSize({ width: 768, height: 1024 })
    await expect(page.locator(`#main-content [data-step="${step}"]`)).toBeVisible()
    const tablet = await page.locator('#main-content').evaluate((element) => {
      const style = getComputedStyle(element)
      return [style.paddingInlineStart, style.paddingInlineEnd]
    })
    expect(tablet, `onboarding ${step}: the column's padding at 768`).toEqual(['32px', '32px'])
    /* Onboarding's column was 48 from tablet width up before the screens pass. */
    await oldFails(page.locator('#main-content'), SCREENS_PASS_OLD_PADDING.onboarding, () => columnPaddingOff(page.locator('#main-content'), 32), `onboarding ${step} at 768, old padding`)
    /* Review of the timing pass: onboarding's header bar was 48 from tablet width up too (md:px-12), now the page's 32 at 768. */
    const bar = page.locator('header:has(form button[type="submit"]) > div').first()
    expect(await columnPaddingOff(bar, 32), `onboarding ${step}: the header bar's padding at 768`).toEqual([])
    await oldFails(bar, SCREENS_PASS_OLD_PADDING.onboardingHeader, () => columnPaddingOff(bar, 32), `onboarding ${step} header at 768, old padding`)
    await page.setViewportSize({ width: 390, height: 844 })
  }

  await open(page, '/sign-up')
  const signUp = page.getByTestId('sign-up-form')
  await signUp.getByLabel('Your name').fill('Demo Measure Owner')
  await signUp.getByLabel('Work email').fill(`owner.${stamp}@measure.demo`)
  await signUp.getByLabel('Brokerage name').fill(`Demo Measure Brokerage ${stamp}`)
  await signUp.getByRole('button', { name: 'Create organisation' }).click()
  await page.waitForURL('**/onboarding/organisation')
  await streamed(page)
  await measure('organisation')

  const organisation = page.getByTestId('organisation-form')
  await organisation.getByLabel('Trade licence number').fill('DEMO-TL-0288')
  await organisation.getByLabel('Licensing authority').fill('Demo Licensing Office')
  await organisation.getByRole('radio', { name: 'Mainland' }).click()
  await organisation.getByRole('button', { name: 'Save and continue' }).click()
  await page.waitForURL('**/onboarding/sector')
  await streamed(page)
  await measure('sector')

  const sector = page.getByTestId('sector-form')
  await sector.getByRole('radio', { name: /Real estate brokerage/ }).click()
  await sector.getByRole('button', { name: 'Save and continue' }).click()
  await page.waitForURL('**/onboarding/officer')
  await streamed(page)
  await measure('officer')

  const officer = page.getByTestId('officer-form')
  await officer.getByLabel("Officer's name").fill('Demo Measure Officer')
  await officer.getByLabel("Officer's work email").fill(`officer.${stamp}@measure.demo`)
  await officer.locator('input[type="file"]').setInputFiles({ name: 'approval.pdf', mimeType: 'application/pdf', buffer: PDF })
  await officer.getByRole('button', { name: 'Upload for the check' }).click()
  await expect(page.getByTestId('officer-status')).toContainText('Waiting for the platform check')
  /* The step with the rule, the approval's status and the button: the status card is a card face too. */
  await measure('officer')
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.waitForURL('**/onboarding/team')
  await streamed(page)
  await measure('team')

  await page.getByTestId('team-skip').click()
  await page.waitForURL('**/onboarding/plan')
  await streamed(page)
  await measure('plan')

  const plan = page.getByTestId('plan-form')
  await plan.getByRole('radio', { name: /^Brokerage/ }).first().click()
  await plan.getByRole('button', { name: 'Save and continue' }).click()
  await page.waitForURL('**/onboarding/done')
  await streamed(page)
  await measure('done')
  /* The two cards of the last step, 24 apart: stacked on a phone, side by side from tablet width. */
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await gapsAre(page.getByTestId('setup-checklist').locator('xpath=ancestor::div[contains(@class,"grid")][1]'), CARD_GAP, `onboarding done cards at ${String(width)}`)
  }
  await context.close()
})

test('the buyer link: lists of cards 24 apart, the parts of a screen 32 (question 271), page padding, at 390 and 1440', async ({ browser }) => {
  const fixtures = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'link-fixtures.json'), 'utf8')) as LinkFixtures
  for (const [width, party, ip] of [
    [390, fixtures.parties.screens390, '198.51.100.126'],
    [1440, fixtures.parties.screens1440, '198.51.100.127'],
  ] as const) {
    const { context, page } = await contextAt(browser, width, ip)
    const flow = page.getByTestId('link-flow')
    const screen = (name: string) => expect(flow).toHaveAttribute('data-screen', name)
    /* Leftovers pass: a screen's flow may have one part only, but across the run some screen must give a gap, or the 32 is never measured. */
    let flowGaps = 0
    /** The sheet (brand, task, foot) and the screen inside it keep 32 between their parts; the content keeps the page padding. */
    const sheet = async (name: string) => {
      const where = `link ${name} at ${String(width)}`
      await gapsAre(page.locator('#main-content'), LINK_PARTS, `${where}: the sheet`, 2)
      /* The flow (back button and stepper, a problem, the screen, a note under it) and the screen's own root, the part that holds its heading. */
      await gapsAre(flow, LINK_PARTS, `${where}: the flow`, 0)
      flowGaps += (await childGaps(flow)).length
      await flow.evaluate((element) => {
        element.querySelector(':scope > [data-measure-screen]')?.removeAttribute('data-measure-screen')
        ;[...element.children].find((child) => child.querySelector('h1') !== null)?.setAttribute('data-measure-screen', '')
      })
      await gapsAre(flow.locator(':scope > [data-measure-screen]'), LINK_PARTS, `${where}: the screen`, 1)
      await padded(page, flow, width, where, false)
      await cardPadding(page, where)
    }

    await open(page, `/l/${party.token}`)
    await expect(flow).toHaveAttribute('data-ready', 'true')
    await screen('welcome')
    await sheet('welcome')
    /* The link's column was padded 24 before the screens pass: 24 from each edge on a phone. */
    if (width === 390) await oldFails(page.locator('#main-content'), SCREENS_PASS_OLD_PADDING.link, () => paddingOff(page, flow, width, false), 'link welcome at 390, old padding')
    await page.getByRole('button', { name: 'Start' }).click()
    await screen('consent')
    await sheet('consent')
    await page.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }).click()
    await page.getByRole('button', { name: 'Agree and continue' }).click()
    await screen('identity')
    await sheet('identity')
    /* The simulated check panel, an index card, was padded 24 before the screens pass. */
    await oldFails(
      page.getByTestId('identity-demo'),
      SCREENS_PASS_OLD_PADDING.identityDemo,
      async () => (await cardPaddingOff(page)).map((card) => `${card.name}: ${card.sides.join(' ')}`),
      `link identity at ${String(width)}, old panel padding`,
    )
    await page.getByRole('button', { name: 'Pass', exact: true }).click()
    await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
    await page.getByRole('button', { name: 'Continue' }).click()

    /* Two owners, so the list has a gap to measure. */
    await screen('owners')
    for (const [name, share] of [
      ['Demo Owner Noor', '60'],
      ['Demo Owner Rami', '40'],
    ] as const) {
      await page.getByRole('button', { name: /^Add (an|another) owner$/ }).first().click()
      await screen('ownerForm')
      await page.getByLabel('Full name').fill(name)
      await page.getByLabel('Share they own, in percent').fill(share)
      await page.getByRole('button', { name: 'Add owner' }).click()
      await screen('owners')
    }
    await expect(page.getByTestId('owner-row')).toHaveCount(2)
    await gapsAre(page.getByTestId('owner-row').first().locator('xpath=..'), CARD_GAP, `link owners at ${String(width)}`)
    await sheet('owners')
    await page.getByRole('button', { name: 'Continue' }).click()

    /* Two sources, the first with two uploads. */
    await screen('funds')
    for (const [kind, amount, details, uploads] of [
      ['Business income', '1400000', 'Demo trading income of the company.', 2],
      ['Savings', '200000', 'Demo savings held by the company.', 0],
    ] as const) {
      await page.getByRole('button', { name: /^Add (a|another) source$/ }).first().click()
      await screen('fundsForm')
      await page.getByRole('combobox', { name: 'What kind of source is it?' }).click()
      await page.getByRole('option', { name: kind }).click()
      await page.getByLabel('Amount in AED').fill(amount)
      await page.getByLabel('Tell us a little more').fill(details)
      for (let i = 0; i < uploads; i += 1) {
        await page.locator('input[type="file"]').setInputFiles({ name: `demo-accounts-${String(i + 1)}.pdf`, mimeType: 'application/pdf', buffer: PDF })
        await expect(page.getByTestId('upload-row').nth(i)).toHaveAttribute('data-status', 'done')
      }
      if (uploads > 1) {
        await gapsAre(page.getByTestId('upload-list'), CARD_GAP, `link uploads at ${String(width)}`)
        await sheet('fundsForm')
      }
      await page.getByRole('button', { name: 'Save this source' }).click()
      await screen('funds')
    }
    await expect(page.getByTestId('funds-row')).toHaveCount(2)
    await gapsAre(page.getByTestId('funds-row').first().locator('xpath=..'), CARD_GAP, `link sources at ${String(width)}`)
    await sheet('funds')
    await page.getByRole('button', { name: 'Continue' }).click()

    await screen('review')
    await gapsAre(page.getByTestId('review-summary'), CARD_GAP, `link review summary at ${String(width)}`)
    await sheet('review')
    expect(flowGaps, `link at ${String(width)}: some screen's flow has a gap to measure`).toBeGreaterThan(0)
    await context.close()
  }
})

/**
 * The page's blocks in order: every drawn child of the site's main (sections, the ink record, a document's
 * body), then the footer. From the bottom of one block's box to where the next one's content starts: its box
 * plus its own top padding (`.ed-sec` is padded by the token), or its box alone when it paints a band of its
 * own (the ink record, padded inside its band) or is the footer (a margin and a rule on its top edge).
 */
function siteGaps(page: Page): Promise<Array<{ from: string; to: string; gap: number }> | null> {
  return page.evaluate(() => {
        const main = document.querySelector('main.ed-main')
        const footer = document.querySelector('footer.ed-footer')
        if (main === null || footer === null) return null
        const blocks = [...main.children, footer].filter((element) => {
          const style = getComputedStyle(element)
          return element.getBoundingClientRect().height > 0 && style.position !== 'absolute' && style.position !== 'fixed'
        })
        const name = (element: Element) => `${element.tagName.toLowerCase()}.${[...element.classList].join('.')}`
        const out: Array<{ from: string; to: string; gap: number }> = []
        for (let i = 1; i < blocks.length; i += 1) {
          const previous = blocks[i - 1] as Element
          const next = blocks[i] as Element
          const style = getComputedStyle(next)
          const band = style.backgroundColor !== 'rgba(0, 0, 0, 0)' || next === footer
          const start = next.getBoundingClientRect().top + (band ? 0 : parseFloat(style.paddingTop))
          out.push({ from: name(previous), to: name(next), gap: Math.round(start - previous.getBoundingClientRect().bottom) })
        }
        return out
  })
}

/* Every marketing address the site spec visits (e2e/site.spec.ts, ROUTES), and the 404. */
const MARKETING = [
  '/',
  '/real-estate',
  '/how-it-works',
  '/inspection',
  '/security',
  '/pricing',
  '/coming-next',
  '/precious-metals-and-stones',
  '/corporate-service-providers',
  '/auditors-and-accountants',
  '/guides',
  '/guides/customer-due-diligence',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
  '/this-page-does-not-exist',
]

test('every marketing page: sections and the footer 96 apart, page padding and the 24 gutter, at 390 and 1440', async ({ browser }) => {
  const guides = await (async () => {
    const { context, page } = await contextAt(browser, 1440, '198.51.100.128')
    await open(page, '/guides')
    const hrefs = await page.locator('main a[href^="/guides/"]').evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute('href') ?? ''))])
    await context.close()
    return hrefs.filter((href) => /^\/guides\/[a-z0-9-]+$/.test(href))
  })()
  expect(guides.length, 'the guides list').toBeGreaterThan(5)
  const routes = [...new Set([...MARKETING, ...guides])]
  const off: string[] = []
  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width, `198.51.100.${String(width === 390 ? 129 : 130)}`)
    for (const route of routes) {
      /* The film frozen at its end, as the site's screenshots take it (e2e/gallery.spec.ts). */
      await open(page, `${route}?t=16&p=1`)
      const where = `${route} at ${String(width)}`
      /* The page's blocks in order, then the footer (siteGaps). */
      const gaps = await siteGaps(page)
      if (gaps === null) {
        off.push(`${where}: no site main or footer`)
        continue
      }
      if (gaps.length === 0) off.push(`${where}: nothing to measure`)
      for (const pair of gaps) if (pair.gap !== MARKETING_SECTION) off.push(`${where}: ${pair.from} to ${pair.to} is ${String(pair.gap)}`)
      /* Page padding: the first rule of the page spans the content, 20 from each edge at 390 and 48 at 1440 (the site's 1440 frame). */
      const rule = page.locator('main.ed-main .ed-rule').first()
      if ((await rule.count()) > 0) {
        const at = await edges(page, rule)
        if (at.start !== PAD[width] || at.end !== PAD[width]) off.push(`${where}: page padding ${String(at.start)} and ${String(at.end)}`)
      }
      if (width === 1440) {
        const gutters = await page.locator('.ed-grid').evaluateAll((grids) => [...new Set(grids.filter((grid) => grid.getBoundingClientRect().height > 0).map((grid) => getComputedStyle(grid).columnGap))])
        if (gutters.join() !== `${String(GUTTER)}px`) off.push(`${where}: gutters ${gutters.join(', ')}`)
      }
    }
    await context.close()
  }
  expect(off, 'brief 6.5 on the marketing pages').toEqual([])

  /* The guides list and the legal pages' body were 128 below the block above them on a desktop before the screens pass. */
  const { context, page } = await contextAt(browser, 1440, '198.51.100.131')
  const sectionsOff = async (): Promise<string[]> => {
    const gaps = await siteGaps(page)
    if (gaps === null) return ['no site main or footer']
    return gaps.filter((pair) => pair.gap !== MARKETING_SECTION).map((pair) => `${pair.from} to ${pair.to} is ${String(pair.gap)}`)
  }
  await open(page, '/guides?t=16&p=1')
  await oldFails(page.locator('main.ed-main .ed-gi-list').first(), SCREENS_PASS_OLD_PADDING.guidesList, sectionsOff, '/guides at 1440, old list padding')
  await open(page, '/privacy?t=16&p=1')
  await oldFails(page.locator('main.ed-main .ed-lg-body').first(), SCREENS_PASS_OLD_PADDING.legalBody, sectionsOff, '/privacy at 1440, old body padding')
  await context.close()
})
