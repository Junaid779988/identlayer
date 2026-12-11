import { expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

/** The demo people on the sign-in page, and where each one lands. Mirrors src/server/personas.ts and access.ts. */
export const PERSONA_HOMES = {
  owner: '/app',
  officer: '/console',
  deputy: '/console',
  agent: '/app',
  'agent-2': '/app',
  viewer: '/app',
  'developer-owner': '/developer',
  'developer-member': '/developer',
  'managed-officer': '/desk',
  'platform-admin': '/admin',
  /* The sector workspaces (M12, M13): demo organisations only, not open to customers. */
  'dealer-officer': '/dealer/officer',
  'dealer-sales': '/dealer',
  'dealer-owner': '/dealer',
  'csp-officer': '/provider/officer',
  'csp-staff': '/provider',
  'auditors-officer': '/provider/officer',
  'auditors-staff': '/provider',
} as const
export type PersonaId = keyof typeof PERSONA_HOMES

export async function signInAs(page: Page, persona: PersonaId): Promise<void> {
  await page.goto('/sign-in')
  await streamed(page)
  await page.locator(`button[data-persona="${persona}"]`).click()
  await page.waitForURL((url) => url.pathname === PERSONA_HOMES[persona])
  await streamed(page)
  await expect(page.locator('#main-content h1')).toBeVisible()
}

/**
 * Waits until the page has finished streaming. React holds each streamed part
 * in a hidden `<div hidden id="S:n">` until it reveals it, and React 19
 * throttles that reveal (up to 300 ms). On a loaded machine the client can
 * render the part itself first, so for that moment the page holds a second,
 * hidden copy of the content and a strict locator finds two. Nobody sees the
 * hidden copy; this waits for it to go before reading the page.
 */
export async function streamed(page: Page): Promise<void> {
  await expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0)
}

/** What the seed wrote for this run: ids of the wireframe deals and the token of the one open buyer link. */
export function seedInfo(): { openLink: { token: string; url: string }; deals: Record<string, string> } {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e', 'seed.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ReturnType<typeof seedInfo>
}

/** Words that must never reach an agent, a buyer or a developer. */
export const REPORT_WORDS = /\b(REAR|STR|SAR|PNMR|CNMR|goAML)\b|suspici|report/i

/** The one shadow the design system has (`shadow-floating`), as the browser computes it. */
const FLOATING_SHADOW = 'rgba(21, 32, 58, 0.12) 0px 12px 32px 0px'

/**
 * The page holds the desktop layout of brief section 6.5 at 1440px: no sideways
 * scroll, the 248px rail beside the content, the content no wider than 1280px,
 * a summary row's cards side by side on one line, and no shadow on anything
 * but a floating layer. Call it with the viewport already at 1440.
 */
export async function holdsDesktopLayout(page: Page, label = page.url()): Promise<void> {
  const viewport = page.viewportSize()
  expect(viewport?.width, 'holdsDesktopLayout needs a 1440px viewport').toBe(1440)
  const layout = await page.evaluate((floating) => {
    const root = document.documentElement
    const rail = document.querySelector('aside')
    const main = document.querySelector('#main-content')
    const content = main?.firstElementChild ?? null
    const summaryTops: number[][] = []
    for (const grid of document.querySelectorAll('#main-content .md\\:grid-cols-12')) {
      const cards = [...grid.children].filter((child) => child.classList.contains('rounded-summary'))
      if (cards.length > 1) summaryTops.push(cards.map((card) => Math.round(card.getBoundingClientRect().top)))
    }
    const shadows: string[] = []
    for (const el of document.querySelectorAll('#main-content *')) {
      const shadow = getComputedStyle(el).boxShadow
      if (shadow !== 'none' && shadow !== floating && !shadow.startsWith('rgb(59, 91, 253)') && !/0px 0px 0px/.test(shadow)) shadows.push(`${el.tagName.toLowerCase()}: ${shadow}`)
    }
    return {
      overflow: root.scrollWidth - root.clientWidth,
      railWidth: rail === null ? 0 : Math.round(rail.getBoundingClientRect().width),
      railVisible: rail !== null && getComputedStyle(rail).display !== 'none',
      mainStart: main === null ? 0 : Math.round(main.getBoundingClientRect().left),
      contentWidth: content === null ? 0 : Math.round(content.getBoundingClientRect().width),
      summaryTops,
      shadows,
    }
  }, FLOATING_SHADOW)
  expect(layout.overflow, `${label} scrolls sideways at 1440`).toBeLessThanOrEqual(0)
  expect(layout.railVisible, `${label} shows the rail at 1440`).toBe(true)
  expect(layout.railWidth, `${label} rail width`).toBe(248)
  expect(layout.mainStart, `${label} content starts after the rail`).toBeGreaterThanOrEqual(248)
  expect(layout.contentWidth, `${label} content width`).toBeLessThanOrEqual(1280)
  for (const tops of layout.summaryTops) expect(new Set(tops).size, `${label} summary row on one line`).toBe(1)
  expect(layout.shadows, `${label} has a shadow outside a floating layer`).toEqual([])
}

/**
 * Tabs from the top of the page into the content and checks the first thing
 * reached there shows a visible focus ring (brief 6.11: 2px cobalt-500).
 */
export async function firstFocusInContentHasRing(page: Page, label = page.url()): Promise<void> {
  await page.locator('body').click({ position: { x: 1, y: 1 } })
  let inside = false
  for (let step = 0; step < 60 && !inside; step += 1) {
    await page.keyboard.press('Tab')
    inside = await page.evaluate(() => {
      const active = document.activeElement
      return active !== null && active.id !== 'main-content' && document.querySelector('#main-content')?.contains(active) === true
    })
  }
  expect(inside, `${label}: the keyboard reaches the content`).toBe(true)
  const ring = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as Element)
    return { outline: style.outlineStyle, width: parseFloat(style.outlineWidth), color: style.outlineColor, shadow: style.boxShadow }
  })
  const visible = (ring.outline !== 'none' && ring.width >= 2) || /0px 0px 0px 2px/.test(ring.shadow)
  expect(visible, `${label}: focus ring ${JSON.stringify(ring)}`).toBe(true)
}
