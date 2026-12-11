/**
 * Motion and keyboard paths through the running app (motion pass, 11 December 2026).
 *
 * Brief 6.8, "One orchestrated moment per surface":
 *  - Console: "when an officer records a decision, the deal's status pill
 *    changes colour over 240ms and the new entry slides into the top of the
 *    file spine (200ms, ease-out)". Checked after "Record decision" and the
 *    server action's revalidation: the pill is the same element as before
 *    (a new element would show its new colour at once), a colour transition
 *    runs on it with 240 ms and the ease-out token, and the new spine entry
 *    is the first one, carries `data-new` and runs `il-spine-in` over 200 ms.
 *  - Buyer flow: "on completion, a check mark draws in 600ms on the final
 *    card": `il-check-draw` runs over 600 ms on the done screen's check.
 *  - "Respect prefers-reduced-motion: replace motion with an instant state
 *    change": with reduced motion the state still changes, and nothing runs.
 *
 * Brief 6.11, "Visible focus rings (2px cobalt-500, 2px offset)" and "Full
 * keyboard paths through the console"; 6.2 principle 7, "The console is
 * keyboard-friendly": from the queue, by Tab, Space, arrow keys inside a
 * radio group and Enter only, to a deal, a match call recorded, back to the
 * deal, a decision recorded, and on to the party, at 1440 and 390. At every
 * stop the ring is 2px solid cobalt-500 with a 2px offset, not clipped by a
 * scrolling ancestor and not under a sticky bar; stops follow the document
 * order; no element sets a positive tabindex; Tab leaves every form (no
 * trap). Arrow keys moving between cards in a list are not checked: brief 6
 * does not ask for them (question 273).
 *
 *   E2E_PORT=3383 E2E_DATA_NAME=motion-e2e NEXT_DIST_DIR=.next-motion \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/motion-fixtures.ts && node_modules/.bin/next build && node_modules/.bin/next start -p 3383' \
 *   node_modules/.bin/playwright test --project=motion
 */
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { signInAs, streamed } from './helpers'

interface Seed {
  deals: Record<'marinaGate' | 'creekVista' | 'palmCourt' | 'harbourRow' | 'cleared' | 'declined' | 'highRisk' | 'estates', string>
  parties: Record<'demoHoldings' | 'creekVistaBuyer' | 'palmCourtBuyer' | 'harbourRowBuyer' | 'highRiskBuyer', string>
}
interface MotionFixtures {
  dealId: string
  parties: Record<'animated' | 'reduced', { partyId: string; name: string; token: string }>
}
const seed = (): Seed => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'seed.json'), 'utf8')) as Seed
const fixtures = (): MotionFixtures => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'motion-fixtures.json'), 'utf8')) as MotionFixtures

test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

/** packages/ui/tokens.css: --ease-out, --cobalt-500. */
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const COBALT_500 = 'rgb(59, 91, 253)'

/** A CSS time ("0.24s", "240ms", "1e-06s") in milliseconds; the first of a list. */
function ms(value: string): number {
  const first = value.split(',')[0]!.trim()
  return first.endsWith('ms') ? Number.parseFloat(first) : Number.parseFloat(first) * 1000
}

/* Console: the decision moment --------------------------------------------- */

interface Seen {
  transitions: { property: string; status: string | null; duration: number }[]
  animations: { name: string; isNew: boolean; first: boolean }[]
}

/**
 * Watches, from before the click, for the transitions and animations the
 * decision moment runs. Each time the page's nodes or the pill's attributes
 * change it asks the browser for the running animations (`getAnimations()`,
 * which brings styles up to date first), and it asks again on every frame, so
 * no animation is missed however quickly the server answers. A new element
 * would start at its end colour, so the pill is marked to prove it is the
 * same element afterwards.
 */
async function listen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: Seen = { transitions: [], animations: [] }
    ;(window as unknown as { __motion: Seen }).__motion = seen
    const pill = document.querySelector('[data-testid="deal-status"] [data-status]')
    if (pill === null) throw new Error('no status pill')
    pill.setAttribute('data-motion-probe', 'before')
    const noted = new WeakSet<Animation>()
    const look = () => {
      for (const animation of document.getAnimations()) {
        if (noted.has(animation)) continue
        const target = (animation.effect as KeyframeEffect | null)?.target ?? null
        if (target === null) continue
        if (animation instanceof CSSTransition && target.closest('[data-testid="deal-status"]') !== null && target.hasAttribute('data-status')) {
          noted.add(animation)
          seen.transitions.push({ property: animation.transitionProperty, status: target.getAttribute('data-status'), duration: Number(animation.effect?.getTiming().duration ?? 0) })
        }
        const spine = target.closest('[data-testid="decision-spine"] ol')
        if (animation instanceof CSSAnimation && spine !== null) {
          noted.add(animation)
          seen.animations.push({ name: animation.animationName, isNew: target.hasAttribute('data-new'), first: spine.firstElementChild === target })
        }
      }
    }
    new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'data-status', 'data-new'] })
    const frame = () => {
      look()
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
}

async function recordHold(page: Page, reason: string): Promise<void> {
  const form = page.getByTestId('decision-form')
  await form.getByRole('radio', { name: 'Put on hold' }).click()
  await form.getByLabel('Reason').fill(reason)
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByText('Decision recorded').first()).toBeVisible()
}

test('recording a decision changes the status pill over 240 ms and slides the new spine entry in over 200 ms', async ({ page }) => {
  const { deals } = seed()
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  await page.goto(`/console/decisions/${deals.palmCourt}`)
  await streamed(page)
  const pill = page.getByTestId('deal-status').locator('[data-status]')
  const before = await pill.getAttribute('data-status')
  expect(before, 'Palm Court is not on hold yet').not.toBe('hold')
  await expect(page.getByTestId('decision-spine').locator('li[data-new]')).toHaveCount(0)

  /* At rest the pill carries the 240 ms colour transition and the ease-out curve (tokens.css --motion-status, --ease-out). */
  const rest = await pill.evaluate((element) => {
    const style = getComputedStyle(element)
    return { property: style.transitionProperty, duration: style.transitionDuration, easing: style.transitionTimingFunction }
  })
  expect(rest.property).toContain('background-color')
  expect(ms(rest.duration)).toBe(240)
  expect(rest.easing.split(/,\s*(?![^(]*\))/)[0]).toBe(EASE_OUT)

  await listen(page)
  await recordHold(page, 'Demo reason: waiting for the buyer to answer the match question.')

  /* After the revalidation: the same pill element, now on hold, and the colour crossed over 240 ms. */
  await expect(pill).toHaveAttribute('data-status', 'hold')
  await expect(pill).toHaveAttribute('data-motion-probe', 'before')
  const entry = page.getByTestId('decision-spine').locator('ol > li').first()
  await expect(entry).toHaveAttribute('data-new', '')
  await expect(page.getByTestId('decision-spine').locator('li[data-new]')).toHaveCount(1)
  await expect(entry).toContainText(/hold/i)
  const entryStyle = await entry.evaluate((element) => {
    const style = getComputedStyle(element)
    return { name: style.animationName, duration: style.animationDuration, easing: style.animationTimingFunction }
  })
  expect(entryStyle.name).toBe('il-spine-in')
  expect(ms(entryStyle.duration)).toBe(200)
  expect(entryStyle.easing).toBe(EASE_OUT)

  const seen = await page.evaluate(() => (window as unknown as { __motion: Seen }).__motion)
  const colour = seen.transitions.filter((row) => row.property === 'background-color' && row.status === 'hold')
  expect(colour.length, `a background colour transition ran on the pill: ${JSON.stringify(seen.transitions)}`).toBeGreaterThan(0)
  expect(colour[0]!.duration).toBe(240)
  const slide = seen.animations.filter((row) => row.name === 'il-spine-in')
  expect(slide, `the new entry slid in, at the top: ${JSON.stringify(seen.animations)}`).toEqual([{ name: 'il-spine-in', isNew: true, first: true }])
})

test('with reduced motion the decision changes the pill and the spine at once', async ({ page }) => {
  const { deals } = seed()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  await page.goto(`/console/decisions/${deals.harbourRow}`)
  await streamed(page)
  const pill = page.getByTestId('deal-status').locator('[data-status]')
  expect(await pill.getAttribute('data-status')).not.toBe('hold')
  await listen(page)
  await recordHold(page, 'Demo reason: identity check to be repeated in person.')

  await expect(pill).toHaveAttribute('data-status', 'hold')
  const pillDuration = await pill.evaluate((element) => getComputedStyle(element).transitionDuration)
  expect(ms(pillDuration), 'no colour transition to watch').toBeLessThanOrEqual(0.01)
  const entry = page.getByTestId('decision-spine').locator('ol > li').first()
  await expect(entry).toHaveAttribute('data-new', '')
  const entryStyle = await entry.evaluate((element) => {
    const style = getComputedStyle(element)
    return { name: style.animationName, opacity: style.opacity, transform: style.transform }
  })
  expect(entryStyle).toEqual({ name: 'none', opacity: '1', transform: 'none' })
  const seen = await page.evaluate(() => (window as unknown as { __motion: Seen }).__motion)
  expect(seen.animations.filter((row) => row.name === 'il-spine-in')).toEqual([])
  expect(seen.transitions.filter((row) => row.duration > 0.01)).toEqual([])
})

/* Buyer flow: the completion check ------------------------------------------ */

const PDF = Buffer.from('%PDF-1.4\n% Demo document for the motion test. This file is synthetic.\n')

/** Walks a buyer link from welcome to the done screen, at 390. */
async function walkToDone(page: Page, token: string, address: string): Promise<void> {
  await page.context().setExtraHTTPHeaders({ 'x-real-ip': address })
  await page.setViewportSize({ width: 390, height: 844 })
  const flow = page.getByTestId('link-flow')
  const onScreen = (screen: string) => expect(flow).toHaveAttribute('data-screen', screen, { timeout: 20_000 })
  await page.goto(`/l/${token}`)
  await streamed(page)
  await expect(flow).toHaveAttribute('data-ready', 'true', { timeout: 20_000 })
  await page.getByRole('button', { name: 'Start' }).click()
  await onScreen('consent')
  await page.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }).click()
  await page.getByRole('button', { name: 'Agree and continue' }).click()
  await onScreen('identity')
  await page.getByRole('button', { name: 'Pass', exact: true }).click()
  await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
  await page.getByRole('button', { name: 'Continue' }).click()
  await onScreen('funds')
  await page.getByRole('button', { name: 'Add a source' }).click()
  await onScreen('fundsForm')
  await page.getByRole('combobox', { name: 'What kind of source is it?' }).click()
  await page.getByRole('option', { name: 'Savings' }).click()
  await page.getByLabel('Amount in AED').fill('1,200,000')
  await page.getByLabel('Tell us a little more').fill('Demo savings held at a demo bank.')
  await page.locator('input[type="file"]').setInputFiles({ name: 'demo-statement.pdf', mimeType: 'application/pdf', buffer: PDF })
  await expect(page.getByTestId('upload-row')).toHaveAttribute('data-status', 'done')
  await page.getByRole('button', { name: 'Save this source' }).click()
  await onScreen('funds')
  await page.getByRole('button', { name: 'Continue' }).click()
  await onScreen('review')
  /* From here, every animation that runs on the page is noted (as in `listen`). */
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { __check: string[] }).__check = seen
    const noted = new WeakSet<Animation>()
    const look = () => {
      for (const animation of document.getAnimations()) {
        if (noted.has(animation) || !(animation instanceof CSSAnimation)) continue
        noted.add(animation)
        seen.push(animation.animationName)
      }
    }
    new MutationObserver(look).observe(document.body, { subtree: true, childList: true })
    const frame = () => {
      look()
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  await page.getByRole('button', { name: 'Send to Demo Realty' }).click()
  await onScreen('done')
}

test('the buyer flow ends with the check drawing in 600 ms', async ({ page }) => {
  const { parties } = fixtures()
  await walkToDone(page, parties.animated.token, '198.51.100.141')
  const mark = page.getByTestId('link-done').getByRole('img', { name: 'Sent' }).locator('path')
  const style = await mark.evaluate((element) => {
    const computed = getComputedStyle(element)
    return { name: computed.animationName, duration: computed.animationDuration, easing: computed.animationTimingFunction, dash: computed.strokeDasharray }
  })
  expect(style.name).toBe('il-check-draw')
  expect(ms(style.duration)).toBe(600)
  expect(style.easing).toBe(EASE_OUT)
  expect(style.dash).not.toBe('none')
  expect(await page.evaluate(() => (window as unknown as { __check: string[] }).__check)).toContain('il-check-draw')
  /* It ends drawn. */
  await expect.poll(() => mark.evaluate((element) => getComputedStyle(element).strokeDashoffset)).toBe('0px')
})

test('with reduced motion the check is drawn at once', async ({ page }) => {
  const { parties } = fixtures()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await walkToDone(page, parties.reduced.token, '198.51.100.142')
  const mark = page.getByTestId('link-done').getByRole('img', { name: 'Sent' }).locator('path')
  const style = await mark.evaluate((element) => {
    const computed = getComputedStyle(element)
    return { name: computed.animationName, offset: computed.strokeDashoffset }
  })
  expect(style).toEqual({ name: 'none', offset: '0px' })
  expect(await page.evaluate(() => (window as unknown as { __check: string[] }).__check)).not.toContain('il-check-draw')
})

/* Console: a keyboard path ------------------------------------------------- */

interface Stop {
  tag: string
  role: string | null
  name: string
  problems: string[]
  after: boolean
}

/**
 * Presses Tab (or Shift+Tab) once and reads the stop: the ring as the browser
 * draws it once any colour transition on it has settled, whether a
 * scrolling ancestor clips the ring or a sticky bar covers the control, and
 * whether the stop comes after the last one in the document.
 */
async function press(page: Page, key: 'Tab' | 'Shift+Tab', previous: { handle: unknown } | null): Promise<Stop> {
  await page.keyboard.press(key)
  return page.evaluate(
    async ({ cobalt, wasBefore }) => {
      const element = document.activeElement as HTMLElement | null
      if (element === null || element === document.body) return { tag: 'BODY', role: null, name: '', problems: [], after: true }
      await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => null)))
      const style = getComputedStyle(element)
      const problems: string[] = []
      if (style.outlineStyle !== 'solid') problems.push(`outline style ${style.outlineStyle}`)
      if (style.outlineWidth !== '2px') problems.push(`outline width ${style.outlineWidth}`)
      if (style.outlineOffset !== '2px') problems.push(`outline offset ${style.outlineOffset}`)
      if (style.outlineColor !== cobalt) problems.push(`outline colour ${style.outlineColor}`)
      const rect = element.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) problems.push('no box')
      /* The ring reaches 4px beyond the box: no ancestor that clips may cut it. */
      const ring = { top: rect.top - 4, bottom: rect.bottom + 4, left: rect.left - 4, right: rect.right + 4 }
      for (let parent = element.parentElement; parent !== null && parent !== document.body; parent = parent.parentElement) {
        const parentStyle = getComputedStyle(parent)
        const clips = (value: string) => value !== 'visible'
        if (!clips(parentStyle.overflowX) && !clips(parentStyle.overflowY)) continue
        const box = parent.getBoundingClientRect()
        /* Only the edges that clip: a box that scrolls one way still clips the other. */
        if (clips(parentStyle.overflowY) && (ring.top < box.top - 0.5 || ring.bottom > box.bottom + 0.5)) problems.push(`ring cut top or bottom by ${parent.tagName}.${parent.className.toString().slice(0, 60)}`)
        if (clips(parentStyle.overflowX) && (ring.left < box.left - 0.5 || ring.right > box.right + 0.5)) problems.push(`ring cut at the side by ${parent.tagName}.${parent.className.toString().slice(0, 60)}`)
      }
      /* Not under a sticky or fixed bar: the control's own centre is the control. */
      const x = Math.min(Math.max(rect.left + rect.width / 2, 0), window.innerWidth - 1)
      const y = Math.min(Math.max(rect.top + Math.min(rect.height, 40) / 2, 0), window.innerHeight - 1)
      const top = document.elementFromPoint(x, y)
      if (top !== null && top !== element && !element.contains(top) && !top.contains(element) && getComputedStyle(element).visibility !== 'hidden') {
        const label = element.closest('label')
        if (label === null || !label.contains(top)) problems.push(`covered by ${top.tagName}.${top.className.toString().slice(0, 60)} at ${Math.round(rect.top)} scroll ${Math.round(window.scrollY)} of ${document.documentElement.scrollHeight - window.innerHeight}`)
      }
      /*
       * The toast region (Radix Toast, a `role="region"` landmark at the end
       * of the body, also reached with F8) hands focus on through its own
       * proxies, so its stops are outside the page's order: their rings are
       * checked, their place is not.
       */
      if (element.closest('[role="region"]') !== null) {
        const name = (element.getAttribute('aria-label') ?? element.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
        return { tag: element.tagName, role: element.getAttribute('role'), name, problems, after: true }
      }
      const last = (window as unknown as { __lastStop?: Element }).__lastStop
      const after = last === undefined || !document.contains(last) ? true : wasBefore ? (last.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING) !== 0 : (last.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      ;(window as unknown as { __lastStop?: Element }).__lastStop = element
      const name = (element.getAttribute('aria-label') ?? element.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || ((element as HTMLButtonElement).labels?.[0]?.innerText ?? element.getAttribute('value') ?? '')
      return { tag: element.tagName, role: element.getAttribute('role'), name, problems, after }
    },
    { cobalt: COBALT_500, wasBefore: key === 'Shift+Tab' && previous !== null },
  )
}

/**
 * Tabs forward until `isTarget` holds for the focused element, checking every
 * stop on the way. Fails if the target is not reached within `limit` presses,
 * if a stop goes back up the document (other than wrapping to the page's
 * start), or if any ring is missing, cut or covered.
 */
async function tabTo(page: Page, what: string, isTarget: (stop: Stop) => boolean, limit = 80): Promise<Stop> {
  const visited: string[] = []
  for (let presses = 0; presses < limit; presses += 1) {
    const stop = await press(page, 'Tab', null)
    visited.push(`${stop.tag} ${stop.name}`)
    /* Right after a navigation the link that was pressed is gone, and the first Tab may rest on the page itself; from there Tab starts at the top. */
    if (stop.tag === 'BODY' && presses === 0) continue
    expect(stop.tag, `Tab left the page before reaching ${what}: ${visited.join(' | ')}`).not.toBe('BODY')
    expect(stop.after, `tab order goes back up the page at "${stop.name}" on the way to ${what}`).toBe(true)
    expect(stop.problems, `focus ring on "${stop.tag} ${stop.name}" on the way to ${what}`).toEqual([])
    if (isTarget(stop)) return stop
  }
  throw new Error(`Tab never reached ${what}: ${visited.join(' | ')}`)
}

/** The same going back up the page with Shift+Tab: each stop comes before the last. */
async function shiftTabTo(page: Page, what: string, isTarget: (stop: Stop) => boolean, limit = 80): Promise<Stop> {
  await page.evaluate(() => delete (window as unknown as { __lastStop?: Element }).__lastStop)
  const visited: string[] = []
  for (let presses = 0; presses < limit; presses += 1) {
    const stop = await press(page, 'Shift+Tab', { handle: null })
    visited.push(`${stop.tag} ${stop.name}`)
    expect(stop.tag, `Shift+Tab left the page before reaching ${what}: ${visited.join(' | ')}`).not.toBe('BODY')
    expect(stop.after, `Shift+Tab order goes down the page at "${stop.name}" on the way to ${what}`).toBe(true)
    expect(stop.problems, `focus ring on "${stop.tag} ${stop.name}" on the way to ${what}`).toEqual([])
    if (isTarget(stop)) return stop
  }
  throw new Error(`Shift+Tab never reached ${what}: ${visited.join(' | ')}`)
}

/**
 * A record page streams in under its skeleton (RecordSuspense). Tab on the
 * skeleton has nothing to reach, so the walk waits, as a person would, for
 * the record itself.
 */
async function recordShown(page: Page): Promise<void> {
  await streamed(page)
  await expect(page.getByTestId('record-loading')).toHaveCount(0)
  await expect(page.locator('#main-content h1')).toBeVisible()
}

const named = (pattern: RegExp) => (stop: Stop) => pattern.test(stop.name)

/** No element in the page sets a positive tabindex, which would pull it out of the document order. */
async function noPositiveTabindex(page: Page): Promise<void> {
  const found = await page.evaluate(() => [...document.querySelectorAll('[tabindex]')].filter((element) => Number(element.getAttribute('tabindex')) > 0).map((element) => element.outerHTML.slice(0, 120)))
  expect(found).toEqual([])
}

/** Leaves a form by Tab and comes back by Shift+Tab: focus is not held inside it. */
async function noTrap(page: Page, formTestId: string): Promise<void> {
  const inside = () => page.evaluate((id) => document.activeElement?.closest(`[data-testid="${id}"]`) !== null, formTestId)
  expect(await inside()).toBe(true)
  for (let presses = 0; presses < 12 && (await inside()); presses += 1) await page.keyboard.press('Tab')
  expect(await inside(), `Tab leaves ${formTestId}`).toBe(false)
  for (let presses = 0; presses < 12 && !(await inside()); presses += 1) await page.keyboard.press('Shift+Tab')
  expect(await inside(), `Shift+Tab comes back into ${formTestId}`).toBe(true)
}

/** Types into the focused field. */
async function type(page: Page, text: string): Promise<void> {
  await page.keyboard.type(text)
}

/**
 * Brief 6.11, "Visible focus rings (2px cobalt-500, 2px offset)": cobalt from
 * the first frame. A control with `transition-colors` (Tailwind v4 lists
 * outline-color in it) used to fade its ring in from its own text colour
 * over 150 ms, because an outline's resting colour is currentColor (CSS
 * Basic UI 4, "outline-color", initial value currentcolor). Tabbed through
 * the deal page with no wait: every stop's outline is cobalt-500 at once and
 * no transition runs on outline-color (review of the motion pass).
 */
test('the focus ring is cobalt from the first frame, with no colour fade', async ({ page }) => {
  const { deals } = seed()
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  await page.goto(`/console/decisions/${deals.creekVista}`)
  await streamed(page)
  await recordShown(page)
  const faded: string[] = []
  for (let presses = 0; presses < 40; presses += 1) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate((cobalt) => {
      const element = document.activeElement as HTMLElement | null
      if (element === null || element === document.body) return null
      const fading = element.getAnimations().some((animation) => animation instanceof CSSTransition && animation.transitionProperty === 'outline-color')
      const colour = getComputedStyle(element).outlineColor
      return colour !== cobalt || fading ? `${element.tagName} ${(element.innerText || element.getAttribute('aria-label') || '').trim().slice(0, 40)}: ${colour}${fading ? ' (fading)' : ''}` : ''
    }, COBALT_500)
    if (stop === null) break
    if (stop !== '') faded.push(stop)
  }
  expect(faded).toEqual([])
})

for (const width of [1440, 390] as const) {
  test(`a keyboard alone goes from the queue to a deal, records a match call and a decision, and reaches the party, at ${width}`, async ({ page }) => {
    const { deals, parties } = seed()
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await signInAs(page, 'officer')
    await page.goto('/console/queue')
    await streamed(page)
    await noPositiveTabindex(page)

    /* The skip link first, then into the queue: the card's own opener for Marina Gate's decision. */
    const skip = await press(page, 'Tab', null)
    expect(skip.name).toBe('Skip to content')
    expect(skip.problems).toEqual([])
    await page.keyboard.press('Enter')
    await page.evaluate(() => delete (window as unknown as { __lastStop?: Element }).__lastStop)
    await tabTo(page, 'the Marina Gate decision in the queue', named(/Demo Holdings Ltd: (waiting for your decision|on hold), rating/))
    await page.keyboard.press('Enter')
    await page.waitForURL(`**/console/decisions/${deals.marinaGate}`)
    await recordShown(page)
    await noPositiveTabindex(page)

    /* The deal's party card names the open match; it opens the review, which comes back to this deal. */
    await tabTo(page, 'the match on the party card', named(/possible sanctions match/i))
    await page.keyboard.press('Enter')
    await page.waitForURL(/\/console\/matches\/[^/]+\/[^/?]+\?from=/)
    await recordShown(page)
    await noPositiveTabindex(page)
    await tabTo(page, 'the first call in the match form', (stop) => stop.role === 'radio')
    /* Inside a radio group the arrow keys move between the options (WAI-ARIA radio group); Space chooses. */
    const partial = page.getByTestId('match-decision-form').getByRole('radio', { name: 'Partial match, more information needed' })
    await page.keyboard.press('ArrowDown')
    /* Radix moves focus between the options a moment after the key (its roving focus). */
    await expect(partial).toBeFocused()
    await page.keyboard.press('Space')
    await expect(partial).toBeChecked()
    await tabTo(page, 'the call reason', (stop) => stop.tag === 'TEXTAREA')
    await type(page, `Demo reason: keyboard call at ${width}, asking the buyer for a second document.`)
    await noTrap(page, 'match-decision-form')
    await tabTo(page, 'Record call', named(/^Record call$/))
    await page.keyboard.press('Enter')
    await expect(page.getByText('Call recorded').first()).toBeVisible()
    await expect(page.getByTestId('match-history')).toContainText(`keyboard call at ${width}`)

    /* Back to the deal by the review's own back link: Shift+Tab up to it, checking each stop. */
    await shiftTabTo(page, 'the back link', named(/^Back to the deal$/))
    await page.keyboard.press('Enter')
    await page.waitForURL(`**/console/decisions/${deals.marinaGate}`)
    await recordShown(page)

    /* The decision, by keyboard: the header's "Record decision" link jumps to the form. */
    await page.evaluate(() => delete (window as unknown as { __lastStop?: Element }).__lastStop)
    await tabTo(page, 'the header link to the decision form', (stop) => stop.tag === 'A' && stop.name === 'Record decision')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#record-decision$/)
    await page.evaluate(() => delete (window as unknown as { __lastStop?: Element }).__lastStop)
    await tabTo(page, 'the decision options', (stop) => stop.role === 'radio')
    /* The first open option takes focus; arrows move to "Put on hold", the last. */
    const hold = page.getByTestId('decision-form').getByRole('radio', { name: 'Put on hold' })
    for (let presses = 0; presses < 3 && !(await hold.evaluate((element) => element === document.activeElement)); presses += 1) {
      const focusedValue = () => page.evaluate(() => document.activeElement?.getAttribute('value') ?? '')
      const before = await focusedValue()
      await page.keyboard.press('ArrowDown')
      await expect.poll(focusedValue).not.toBe(before)
    }
    await expect(hold).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page.getByTestId('decision-form').getByRole('radio', { name: 'Put on hold' })).toBeChecked()
    await tabTo(page, 'the decision reason', (stop) => stop.tag === 'TEXTAREA')
    await type(page, `Demo reason: keyboard decision at ${width}, waiting for the second document.`)
    await noTrap(page, 'decision-form')
    await tabTo(page, 'Record decision', (stop) => stop.tag === 'BUTTON' && stop.name === 'Record decision')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Decision recorded').first()).toBeVisible()
    await expect(page.getByTestId('decision-history')).toContainText(`keyboard decision at ${width}`)
    await expect(page.getByTestId('deal-status').locator('[data-status]')).toHaveAttribute('data-status', 'hold')

    /*
     * The toast ("Decision recorded") floats over the bottom of the window for
     * 5 seconds. Held open under the pointer (Radix pauses its timer while the
     * pointer is on the region), Tab on to the end of the page: no control is
     * hidden under it (WCAG 2.2 SC 2.4.11), the last ones included.
     */
    const toast = page.locator('ol li[data-state="open"]', { hasText: 'Decision recorded' })
    await toast.hover()
    await page.evaluate(() => delete (window as unknown as { __lastStop?: Element }).__lastStop)
    for (let presses = 0; presses < 80; presses += 1) {
      const stop = await press(page, 'Tab', null)
      if (stop.tag === 'BODY' || stop.tag === 'NEXTJS-PORTAL') break
      expect(stop.problems, `focus ring on "${stop.tag} ${stop.name}" below the decision, with the toast showing`).toEqual([])
    }
    await expect(toast).toBeVisible()

    /* And on to the party: Shift+Tab back up the page to the deal's party card. */
    await shiftTabTo(page, 'the party on the deal', (stop) => stop.tag === 'A' && stop.name === 'Demo Holdings Ltd', 160)
    await page.keyboard.press('Enter')
    await page.waitForURL(`**/console/parties/${parties.demoHoldings}`)
    await recordShown(page)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Demo Holdings Ltd')
    await noPositiveTabindex(page)
    /* Every stop on the party page, to the end of the page, has its ring. */
    await page.evaluate(() => delete (window as unknown as { __lastStop?: Element }).__lastStop)
    for (let presses = 0; presses < 120; presses += 1) {
      const stop = await press(page, 'Tab', null)
      /* The end of the page; `next dev` adds its own tools there, which a production build does not have. */
      if (stop.tag === 'BODY' || stop.tag === 'NEXTJS-PORTAL') break
      expect(stop.problems, `focus ring on "${stop.tag} ${stop.name}" on the party page`).toEqual([])
    }
  })
}
