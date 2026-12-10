/**
 * Milestone screenshots. Not part of the smoke run.
 *
 *   MILESTONE=m2 pnpm --filter @identlayer/compliance screens
 *
 * Writes docs/screens/<milestone>/<name>-<width>.png for each page below at
 * 1440 and 390 wide, device scale factor 2 (brief 6.12; they were at 1
 * until the screens pass): the full page, or the window when the full page
 * would pass 1.5 MB. English only. Add a page by adding a line to PAGES.
 */
import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { seedInfo, signInAs, type PersonaId, streamed } from './helpers'

const MILESTONE = process.env['MILESTONE'] ?? 'm2'
if (!/^[a-z0-9][a-z0-9-]*$/.test(MILESTONE)) throw new Error('MILESTONE must be a short name such as m2')
const OUT = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', MILESTONE)
const WIDTHS = [1440, 390] as const
const MAX_BYTES = 1.5 * 1024 * 1024

test.use({ deviceScaleFactor: 2 })

const PAGES: { name: string; path: string | (() => string); persona?: PersonaId }[] = [
  { name: 'marketing-home', path: '/' },
  { name: 'sign-in', path: '/sign-in' },
  { name: 'buyer-link', path: () => `/l/${seedInfo().openLink.token}` },
  { name: 'workspace-home', path: '/app', persona: 'agent' },
  { name: 'console-home', path: '/console', persona: 'officer' },
  { name: 'console-not-for-you', path: '/console', persona: 'agent' },
  { name: 'developer-home', path: '/developer', persona: 'developer-owner' },
  { name: 'desk-home', path: '/desk', persona: 'managed-officer' },
  { name: 'admin-home', path: '/admin', persona: 'platform-admin' },
  { name: 'billing', path: '/app/billing', persona: 'owner' },
  { name: 'status', path: '/status' },
  { name: 'not-found', path: '/no-such-page' },
]

test.beforeAll(() => fs.mkdirSync(OUT, { recursive: true }))

for (const entry of PAGES) {
  for (const width of WIDTHS) {
    test(`${entry.name} at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      if (entry.persona) await signInAs(page, entry.persona)
      await page.goto(typeof entry.path === 'string' ? entry.path : entry.path())
      await streamed(page)
      await page.waitForLoadState('networkidle')
      const file = path.join(OUT, `${entry.name}-${width}.png`)
      await page.screenshot({ path: file, fullPage: true, animations: 'disabled' })
      if (fs.statSync(file).size >= MAX_BYTES) {
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.screenshot({ path: file, animations: 'disabled' })
      }
      expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
      expect(fs.readFileSync(file).readUInt32BE(16), file).toBe(width * 2)
    })
  }
}
