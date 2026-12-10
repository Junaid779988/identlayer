/**
 * A key screen and its detail (polish pass, 10 December 2026). Brief 6.12 asks
 * for "screenshots of its key screens at 1440px and 390px wide". Some passes
 * saved only one card, cropped from the page, under the screen's own name
 * (`console/decision-risk-meter`, `dpms/supplier-spine`), which shows neither
 * the shell nor where the card sits. Each such shot is now two files:
 *
 * - `<name>-<width>.png`: the screen as a person sees it, the whole window at
 *   the context's viewport (390 by 844 or 1440 by 900 CSS px, device scale
 *   factor 2), scrolled so the card and its section heading are in view,
 *   shell and sticky header as they are;
 * - `<name>-detail-<width>.png`: the card alone, as before, an extra detail.
 *
 * Both must be under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, type Locator } from '@playwright/test'

export const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024

/**
 * What a key screen must show (polish review): the surface's shell in the
 * window (the rail at 1440, the top bar at 390), and no heading cut by the top
 * edge or drawn under the sticky bar.
 */
async function expectWholeScreen(target: Locator, file: string): Promise<void> {
  const problems = await target.evaluate((card) => {
    const found: string[] = []
    const inView = (rect: DOMRect): boolean => rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth
    const shell = [...document.querySelectorAll('header, nav, aside')].filter((element) => element.closest('main') === null && inView(element.getBoundingClientRect()))
    if (shell.length === 0) found.push('no header, nav or rail in the window')
    let bar = 0
    for (const element of document.querySelectorAll('body *')) {
      const style = getComputedStyle(element)
      if (style.position !== 'sticky' && style.position !== 'fixed') continue
      const rect = element.getBoundingClientRect()
      if (rect.top <= 1 && rect.width > window.innerWidth * 0.5 && rect.height < 200) bar = Math.max(bar, rect.bottom)
    }
    for (const heading of document.querySelectorAll('main h1, main h2, main h3')) {
      const rect = heading.getBoundingClientRect()
      if (rect.height > 0 && rect.top < bar - 1 && rect.bottom > bar + 1) found.push(`heading "${heading.textContent?.trim().slice(0, 40) ?? ''}" cut at the top`)
    }
    /* The heading of the card's section, when it sits close above the card, is in the window below the bar. */
    const above = [...document.querySelectorAll('main h1, main h2, main h3')].filter((node) => node.getBoundingClientRect().height > 0).filter((heading) => !card.contains(heading) && heading.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)
    const titled = [...document.querySelectorAll('main h1, main h2, main h3')].some((node) => card.contains(node) && node.getBoundingClientRect().height > 0 && node.getBoundingClientRect().top - card.getBoundingClientRect().top < 48)
    if (titled) {
      const rect = card.getBoundingClientRect()
      if (rect.top < bar) found.push('the card opens with its heading, and the heading is not in the window')
    } else if (above !== undefined) {
      const rect = above.getBoundingClientRect()
      const close = card.getBoundingClientRect().top - rect.top < window.innerHeight * 0.4
      if (close && (rect.top < bar || rect.bottom > window.innerHeight)) found.push(`section heading "${above.textContent?.trim().slice(0, 40) ?? ''}" out of the window`)
    }
    return found
  })
  expect(problems, file).toEqual([])
}

export async function keyScreenWithDetail(target: Locator, surface: string, name: string, width: number): Promise<void> {
  const page = target.page()
  const dir = path.join(SCREENS, surface)
  fs.mkdirSync(dir, { recursive: true })
  const screen = path.join(dir, `${name}-${width}.png`)
  const detail = path.join(dir, `${name}-detail-${width}.png`)

  await target.waitFor({ state: 'visible' })
  /*
   * The card's section heading (the nearest h1 to h3 before it) set just under
   * the sticky bar, so the reader sees what the card belongs to; the card's own
   * top when that heading is far above it. expectWholeScreen holds the same rule.
   */
  await target.evaluate((element) => {
    let bar = 0
    for (const node of document.querySelectorAll('body *')) {
      const style = getComputedStyle(node)
      if (style.position !== 'sticky' && style.position !== 'fixed') continue
      const rect = node.getBoundingClientRect()
      if (rect.top <= 1 && rect.width > window.innerWidth * 0.5 && rect.height < 200) bar = Math.max(bar, rect.bottom)
    }
    const headings = [...document.querySelectorAll('main h1, main h2, main h3')].filter((node) => node.getBoundingClientRect().height > 0)
    /* The section heading: the nearest heading before the card, when it sits within 40% of a window above it. */
    const above = headings.filter((heading) => !element.contains(heading) && heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)
    const gap = 16
    const top = (node: Element): number => node.getBoundingClientRect().top + window.scrollY
    const targetTop = top(element)
    let y = targetTop - bar - gap
    /* A card that opens with its own heading (a section) is its own anchor. */
    const titled = headings.some((node) => element.contains(node) && node.getBoundingClientRect().top - element.getBoundingClientRect().top < 48)
    if (!titled && above !== undefined && targetTop - top(above) < window.innerHeight * 0.4) y = top(above) - bar - gap
    window.scrollTo({ top: Math.max(0, y), behavior: 'instant' })
    /* At the foot of a page the scroll stops short; a heading it leaves under the bar is brought down below it. */
    for (let tries = 0; tries < 5; tries++) {
      const cut = headings.find((node) => {
        const rect = node.getBoundingClientRect()
        return rect.height > 0 && rect.top < bar - 1 && rect.bottom > bar + 1
      })
      if (cut === undefined) break
      window.scrollBy({ top: cut.getBoundingClientRect().top - bar - gap, behavior: 'instant' })
    }
  })
  await page.waitForTimeout(300)
  await expectWholeScreen(target, screen)
  await page.screenshot({ path: screen })
  expect(fs.statSync(screen).size, screen).toBeLessThan(MAX_BYTES)

  /*
   * An element shot scrolls the page; a sticky bar would be drawn over the
   * element. The bar is made static for this shot only and put back after, so a
   * later key screen on the same page still shows the shell.
   */
  const unstick = await page.addStyleTag({ content: 'header, nav, [class*="sticky"] { position: static !important; }' })
  await target.screenshot({ path: detail })
  await unstick.evaluate((node) => (node as Element).remove())
  expect(fs.statSync(detail).size, detail).toBeLessThan(MAX_BYTES)
}
