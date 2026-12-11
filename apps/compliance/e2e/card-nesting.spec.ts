/**
 * Brief 6.6: "Cards are never nested more than one level deep." On the DOM of
 * key screens of every surface (sector pass, 11 December 2026): a card may
 * hold cards, but a card inside a card holds none. A card is what the card
 * components mark (`data-card`, packages/ui cards.tsx) or anything drawn with
 * a card radius by hand (src/test/card-nesting.ts, which checks the link
 * screens' component trees the same way). At 1440 and at 390 (payloads pass):
 * a narrow screen stacks what sits side by side, and a panel can fold into
 * a card there.
 *
 * Runs on the same server as sector-words (see the top of e2e/sector-words.spec.ts):
 *
 *   node_modules/.bin/playwright test --project=card-nesting
 */
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { signInAs, streamed, type PersonaId } from './helpers'

interface Seed {
  deals: Record<string, string>
  parties: Record<string, string>
  dealer: Record<string, string>
  engagements: { csp: { engagementId: string } }
}
const seed = (): Seed => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'seed.json'), 'utf8')) as Seed
const linkFixtures = (): { dealer: { company: { token: string } } } => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'sector-link-fixtures.json'), 'utf8'))

const CARD_RADII = ['rounded-index', 'rounded-summary', 'rounded-row', 'rounded-evidence']

/** Every chain of cards deeper than two in the page's main content, named by each card's kind or radius and its first words. */
async function deepCards(page: Page): Promise<string[]> {
  return page.evaluate((radii) => {
    const isCard = (element: Element) => element.hasAttribute('data-card') || radii.some((name) => element.classList.contains(name))
    const name = (element: Element) => `${element.getAttribute('data-card') ?? radii.find((item) => element.classList.contains(item))}: ${(element.textContent ?? '').trim().slice(0, 40)}`
    const root = document.querySelector('#main-content') ?? document.body
    const out: string[] = []
    for (const element of root.querySelectorAll('*')) {
      if (!isCard(element)) continue
      const chain = [element]
      for (let parent = element.parentElement; parent !== null && parent !== root.parentElement; parent = parent.parentElement) if (isCard(parent)) chain.unshift(parent)
      if (chain.length > 2) out.push(chain.map(name).join(' > '))
    }
    return out
  }, CARD_RADII)
}

test.describe.configure({ mode: 'serial' })
test.setTimeout(480_000)

test('no key screen nests a card more than one level deep, at 1440 and at 390', async ({ page, context }) => {
  const s = seed()
  const screens: Array<[PersonaId | null, string]> = [
    [null, '/design'],
    [null, `/l/${linkFixtures().dealer.company.token}`],
    ['officer', '/console'],
    ['officer', '/console/queue'],
    ['officer', '/console/matches'],
    ['officer', '/console/parties'],
    ['officer', '/console/reports'],
    ['officer', `/console/decisions/${s.deals['marinaGate']}`],
    ['officer', `/console/parties/${s.parties['demoHoldings']}`],
    ['agent', '/app'],
    ['agent', `/app/deals/${s.deals['marinaGate']}`],
    ['developer-owner', '/developer'],
    ['managed-officer', '/desk'],
    ['dealer-sales', '/dealer'],
    ['dealer-officer', '/dealer/officer'],
    ['dealer-officer', `/dealer/officer/sales/${s.dealer['saleCash']}`],
    ['csp-staff', '/provider'],
    ['csp-officer', '/provider/officer'],
    ['csp-officer', `/provider/officer/${s.engagements.csp.engagementId}`],
  ]
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.230' })
  const failures: string[] = []
  let checked = 0
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
    let signedIn: PersonaId | null = null
    for (const [persona, route] of screens) {
      if (persona !== null && persona !== signedIn) {
        await context.clearCookies()
        await signInAs(page, persona)
        signedIn = persona
      }
      await page.goto(route)
      await streamed(page)
      await expect(page.locator('#main-content')).toBeVisible()
      await page.waitForLoadState('networkidle')
      expect(await page.evaluate(() => window.innerWidth), route).toBe(width)
      for (const chain of await deepCards(page)) failures.push(`${width} ${route}: ${chain}`)
      checked += 1
    }
  }
  expect(failures).toEqual([])
  expect(checked).toBe(screens.length * 2)

  /* The check finds a chain when there is one: a card drawn by hand inside a row card inside an index card. */
  await page.evaluate(() => {
    const outer = document.createElement('div')
    outer.setAttribute('data-card', 'index')
    outer.innerHTML = '<div data-card="row"><div class="rounded-evidence">Demo nested</div></div>'
    document.querySelector('#main-content')?.append(outer)
  })
  expect(await deepCards(page)).toEqual(['index: Demo nested > row: Demo nested > rounded-evidence: Demo nested'])
})
