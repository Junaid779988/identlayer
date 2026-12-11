/**
 * The keyboard walk's helpers (motion pass, 11 December 2026; moved here and
 * widened in the checks pass, the same day): Tab and Shift+Tab one stop at a
 * time, and at every stop the focus ring of brief 6.11 ("Visible focus rings
 * (2px cobalt-500, 2px offset)") as the browser draws it: its style, that no
 * scrolling ancestor clips it, that the whole ring box is inside the window,
 * and that no fixed or sticky layer is drawn over any part of it (WCAG 2.2
 * SC 2.4.11, focus not obscured). Used by e2e/motion.spec.ts (the brokerage
 * console) and e2e/keyboard-sectors.spec.ts (the dealer and provider officer
 * files and the managed desk).
 */
import { expect, type Page } from '@playwright/test'
import { streamed } from './helpers'

/** packages/ui/tokens.css: --cobalt-500. */
export const COBALT_500 = 'rgb(59, 91, 253)'

export interface Stop {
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
export async function press(page: Page, key: 'Tab' | 'Shift+Tab', previous: { handle: unknown } | null): Promise<Stop> {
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
      /*
       * The whole ring is in view and on top (checks pass, 11 December 2026).
       * Before, only the control's centre was looked at, so a ring cut at the
       * window's edge or half under a sticky bar passed. Now: the ring's box
       * (the control's box plus the 2px offset and the 2px outline) lies inside
       * the window, unless the control is taller or wider than the window, and
       * at its four corners, the middle of each edge and the control's centre
       * nothing fixed or sticky that is not the control's own ancestor is
       * drawn over it (an outline is not hit-tested, so at a point on the ring
       * the page under it answers, and only a positioned layer above it can
       * hide it).
       */
      const viewWidth = document.documentElement.clientWidth
      const viewHeight = window.innerHeight
      /*
       * A multi-line field is scrolled so its caret line shows, not its whole
       * box (Chromium scrolls the caret into view on focus), so for a
       * textarea the ring's top edge and first line must be in the window and
       * its lower edge may run below it.
       */
      const multiLine = element.tagName === 'TEXTAREA' && ring.top >= -0.5 && ring.top + 48 <= viewHeight + 0.5
      const tall = ring.bottom - ring.top > viewHeight || multiLine
      const wide = ring.right - ring.left > viewWidth
      if (!wide && (ring.left < -0.5 || ring.right > viewWidth + 0.5)) problems.push(`ring outside the window at the side (${Math.round(ring.left)} to ${Math.round(ring.right)} of ${viewWidth})`)
      if (!tall && (ring.top < -0.5 || ring.bottom > viewHeight + 0.5)) problems.push(`ring outside the window top or bottom (${Math.round(ring.top)} to ${Math.round(ring.bottom)} of ${viewHeight}, scroll ${Math.round(window.scrollY)})`)
      /*
       * Where a layer and the control overlap, which is drawn on top: the
       * stack level of the nearest positioned ancestor that sets a z-index
       * (CSS 2.1 appendix E), positioned boxes with no z-index at 0 and
       * content that is not positioned under them; at the same level the one
       * later in the document. The skip link (fixed, z-index 50) is above the
       * sticky rail; a control in the page's flow is under the sticky top bar.
       */
      const level = (node: Element): number => {
        let found = -0.5
        for (let at: Element | null = node; at !== null; at = at.parentElement) {
          const style = getComputedStyle(at)
          if (style.position === 'static') continue
          if (style.zIndex !== 'auto') return Number(style.zIndex)
          found = 0
        }
        return found
      }
      const ownLevel = level(element)
      const layerOver = (top: Element): Element | null => {
        for (let node: Element | null = top; node !== null && !node.contains(element); node = node.parentElement) {
          const position = getComputedStyle(node).position
          if (position !== 'fixed' && position !== 'sticky') continue
          const layer = level(node)
          const later = (element.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
          if (layer > ownLevel || (layer === ownLevel && later)) return node
        }
        return null
      }
      const inset = 1
      const xs = [ring.left + inset, (ring.left + ring.right) / 2, ring.right - inset]
      const ys = [ring.top + inset, (ring.top + ring.bottom) / 2, ring.bottom - inset]
      for (const x of xs) {
        for (const y of ys) {
          if (x < 0 || y < 0 || x > viewWidth - 1 || y > viewHeight - 1) continue
          const top = document.elementFromPoint(x, y)
          if (top === null || top === element || element.contains(top)) continue
          const over = layerOver(top)
          if (over !== null && getComputedStyle(element).visibility !== 'hidden') {
            const label = element.closest('label')
            if (label === null || !label.contains(top)) problems.push(`ring covered at ${Math.round(x)},${Math.round(y)} by ${over.tagName}.${over.className.toString().slice(0, 60)} (scroll ${Math.round(window.scrollY)})`)
          }
        }
      }
      /* The control's own centre is the control, or its label (a radio's text). */
      const x = Math.min(Math.max(rect.left + rect.width / 2, 0), viewWidth - 1)
      const y = Math.min(Math.max(rect.top + Math.min(rect.height, 40) / 2, 0), viewHeight - 1)
      const centre = document.elementFromPoint(x, y)
      if (centre !== null && centre !== element && !element.contains(centre) && !centre.contains(element) && getComputedStyle(element).visibility !== 'hidden') {
        const label = element.closest('label')
        if (label === null || !label.contains(centre)) problems.push(`covered by ${centre.tagName}.${centre.className.toString().slice(0, 60)} at ${Math.round(rect.top)} scroll ${Math.round(window.scrollY)} of ${document.documentElement.scrollHeight - window.innerHeight}`)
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
export async function tabTo(page: Page, what: string, isTarget: (stop: Stop) => boolean, limit = 80): Promise<Stop> {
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
export async function shiftTabTo(page: Page, what: string, isTarget: (stop: Stop) => boolean, limit = 80): Promise<Stop> {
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
export async function recordShown(page: Page): Promise<void> {
  await streamed(page)
  await expect(page.getByTestId('record-loading')).toHaveCount(0)
  await expect(page.locator('#main-content h1')).toBeVisible()
}

export const named = (pattern: RegExp) => (stop: Stop) => pattern.test(stop.name)

/** No element in the page sets a positive tabindex, which would pull it out of the document order. */
export async function noPositiveTabindex(page: Page): Promise<void> {
  const found = await page.evaluate(() => [...document.querySelectorAll('[tabindex]')].filter((element) => Number(element.getAttribute('tabindex')) > 0).map((element) => element.outerHTML.slice(0, 120)))
  expect(found).toEqual([])
}

/** Leaves a form by Tab and comes back by Shift+Tab: focus is not held inside it. */
export async function noTrap(page: Page, formTestId: string): Promise<void> {
  const inside = () => page.evaluate((id) => document.activeElement?.closest(`[data-testid="${id}"]`) !== null, formTestId)
  expect(await inside()).toBe(true)
  for (let presses = 0; presses < 12 && (await inside()); presses += 1) await page.keyboard.press('Tab')
  expect(await inside(), `Tab leaves ${formTestId}`).toBe(false)
  for (let presses = 0; presses < 12 && !(await inside()); presses += 1) await page.keyboard.press('Shift+Tab')
  expect(await inside(), `Shift+Tab comes back into ${formTestId}`).toBe(true)
}

/** Types into the focused field. */
export async function type(page: Page, text: string): Promise<void> {
  await page.keyboard.type(text)
}

