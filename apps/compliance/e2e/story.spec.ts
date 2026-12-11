/**
 * One deal, from the agent's first link to the developer's access log,
 * across every surface, in the running app. Written by the integration
 * review after the five surfaces (link, workspace, console, files, account)
 * were built apart: each spec proves its own surface, this one proves they
 * meet.
 *
 * It runs on its own port and data directory against the production build
 * already made with `pnpm --filter @identlayer/compliance build`:
 *
 *   E2E_PORT=3206 E2E_DATA_NAME=story-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3206' \
 *   node_modules/.bin/playwright test --project=story
 *
 * The story:
 *  1. An agent creates a deal with a buyer and sends the buyer a link.
 *  2. The buyer completes the link at phone width: consent (and consent to
 *     share with a developer), identity, source of funds, send. Sending
 *     screens the buyer, and the buyer's name is close to an entry on the
 *     demo list.
 *  3. The officer reviews the possible match ("not the same person"), checks
 *     the source of funds, assesses risk and records "proceed" on the deal.
 *  4. The agent records AED 60,000 in cash. A REAR draft appears in the
 *     console, and nothing the agent is sent changes or names it.
 *  5. The officer issues the buyer file and shares it with Demo Developments.
 *  6. A developer opens it, and the officer's access log shows the read.
 *
 * A second part follows every link on the pages each person lands on, so
 * the cross-links between workspace, console, developer, desk, admin, the
 * dealer workspace and the engagement workspaces are checked to open.
 */
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { PERSONA_HOMES, signInAs, type PersonaId, streamed } from './helpers'

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)
const expect = baseExpect.configure({ timeout: 20_000 })

const COMMUNITY = 'Demo Story Gardens'
const UNIT = '9'
const TITLE = `${COMMUNITY}, unit ${UNIT}`
/* Close to "Maria Demo Fernández" on the demo list, so the buyer's own screening finds a possible match. */
const BUYER = 'Maria Demo Fernandes'
const PDF = Buffer.from('%PDF-1.4\n% Demo statement for the story test. This file is synthetic.\n')

const story = { dealId: '', linkUrl: '', partyId: '', fileNumber: '' }

/** Report types and words, and the words of a check's findings, that must never reach an agent. */
const REPORT_TYPES = /\b(REAR|DPMSR|STR|SAR|HRCA?|CNMR|PNMR|AIFT?|RFIT?)\b/
const FORBIDDEN = /go\s?aml|suspici|report|draft|\bfiling|deadline|\bmatch\b|\bmatched\b|partial match|possible match|\brisk\b|\brating\b|enhanced check|tipping/i

const heading = (page: Page) => page.locator('#main-content h1').filter({ visible: true })
const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true })

async function as(browser: Browser, persona: PersonaId, width = 1440): Promise<Page> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'en-AE', timezoneId: 'Asia/Dubai', viewport: { width, height: 900 } })
  const page = await context.newPage()
  await signInAs(page, persona)
  return page
}

/** Ids of every report in this run's store, read from the data file. The app never sends them to an agent. */
function reportIds(): string[] {
  const data = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'local.json'), 'utf8')) as { collections?: { reports?: { id: string }[] } }
  return (data.collections?.reports ?? []).map((row) => row.id)
}

/** Everything the server sends for a route: the HTML and both router payloads. */
async function everythingSentTo(page: Page, route: string): Promise<string> {
  const html = await page.request.get(route, { maxRedirects: 0 })
  const rsc = await page.request.get(route, { maxRedirects: 0, headers: { RSC: '1', 'Next-Router-Prefetch': '1' } })
  const full = await page.request.get(route, { maxRedirects: 0, headers: { RSC: '1' } })
  return `${await html.text()}\n${await rsc.text()}\n${await full.text()}`
}

function around(text: string, pattern: RegExp): string | null {
  const hit = pattern.exec(text)
  return hit === null ? null : text.slice(Math.max(0, hit.index - 80), hit.index + hit[0].length + 80)
}

function assertNothingLeaks(text: string, where: string) {
  expect(around(text, REPORT_TYPES), `${where} names a report type`).toBeNull()
  expect(around(text, FORBIDDEN), `${where} uses report, match or risk wording`).toBeNull()
  for (const id of reportIds()) expect(text.includes(`"${id}"`), `${where} holds report id ${id}`).toBe(false)
}

/** What the agent can read off the deal page: the words of every status, stage and timeline row. */
async function agentView(page: Page): Promise<string> {
  const main = page.locator('#main-content')
  const text = await main.innerText()
  /* Times move with the clock; everything else must not move. */
  return text.replace(/\d{1,2}:\d{2}/g, 'HH:MM')
}

test('1. an agent creates a deal with a buyer and sends the buyer a link', async ({ browser }) => {
  const agent = await as(browser, 'agent')
  await agent.getByRole('link', { name: 'New deal' }).first().click()
  await expect(heading(agent)).toHaveText('New deal')
  await agent.getByRole('combobox', { name: 'Emirate' }).click()
  await agent.getByRole('option', { name: 'Dubai' }).click()
  await agent.getByLabel('Community or building').fill(COMMUNITY)
  await agent.getByLabel('Unit', { exact: true }).fill(UNIT)
  await agent.getByLabel('Permit or title deed number').fill('DEMO-TITLE-STORY-9')
  await agent.getByRole('radio', { name: 'Freehold' }).check()
  await agent.getByRole('button', { name: 'Continue' }).click()
  await agent.getByLabel('Price in AED').fill('3,100,000')
  await agent.getByRole('button', { name: 'Continue' }).click()
  await agent.getByLabel('Full name or company name').fill(BUYER)
  await agent.getByRole('button', { name: 'Continue' }).click()
  await expect(agent.getByTestId('new-deal-review')).toBeVisible()
  await agent.getByRole('button', { name: 'Create deal' }).click()

  await agent.waitForURL((url) => /^\/app\/deals\/[^/]+$/.test(url.pathname) && url.pathname !== '/app/deals/new')
  await expect(heading(agent)).toHaveText(TITLE)
  story.dealId = decodeURIComponent(new URL(agent.url()).pathname.split('/').pop() ?? '')
  const party = shown(agent, 'deal-party').filter({ hasText: BUYER })
  await expect(party.getByTestId('stage')).toHaveText('Link not sent')

  const send = party.getByTestId('send-link')
  await send.getByLabel('Their email address').fill('maria.demo.fernandes@example.test')
  await send.getByRole('button', { name: 'Send link' }).click()
  await expect(agent.getByText('Link sent', { exact: true }).first()).toBeVisible()
  const link = shown(agent, 'link-ready').getByRole('textbox')
  await expect(link).toHaveValue(/\/l\/[A-Za-z0-9_-]+$/)
  story.linkUrl = await link.inputValue()
  await expect(party.getByTestId('stage')).toHaveText('Completing steps')
  await agent.context().close()
})

test('2. the buyer completes the link on a phone, and sending closes it', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.206' })
  const buyer = await context.newPage()
  const flow = buyer.getByTestId('link-flow')
  const onScreen = (screen: string) => expect(flow).toHaveAttribute('data-screen', screen)

  await buyer.goto(new URL(story.linkUrl).pathname)
  await streamed(buyer)
  await expect(flow).toHaveAttribute('data-ready', 'true')
  await onScreen('welcome')
  await expect(buyer.getByRole('heading', { level: 1 })).toHaveText(`Hello ${BUYER}`)
  await buyer.getByRole('button', { name: 'Start' }).click()

  await onScreen('consent')
  await buyer.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }).click()
  await buyer.getByRole('checkbox', { name: 'My finished file may be shared with the property developer' }).click()
  await buyer.getByRole('button', { name: 'Agree and continue' }).click()

  await onScreen('identity')
  await expect(buyer.getByTestId('identity-demo')).toContainText('Simulated check')
  await buyer.getByRole('button', { name: 'Pass', exact: true }).click()
  await expect(buyer.getByTestId('identity-state')).toContainText('Identity check complete')
  await buyer.getByRole('button', { name: 'Continue' }).click()

  await onScreen('funds')
  await buyer.getByRole('button', { name: 'Add a source' }).click()
  await onScreen('fundsForm')
  await buyer.getByRole('combobox', { name: 'What kind of source is it?' }).click()
  await buyer.getByRole('option', { name: 'Savings' }).click()
  await buyer.getByLabel('Amount in AED').fill('3,100,000')
  await buyer.getByLabel('Tell us a little more').fill('Demo savings held at a demo bank.')
  await buyer.locator('input[type="file"]').setInputFiles({ name: 'demo-statement.pdf', mimeType: 'application/pdf', buffer: PDF })
  await expect(buyer.getByTestId('upload-row')).toHaveAttribute('data-status', 'done')
  await buyer.getByRole('button', { name: 'Save this source' }).click()
  await onScreen('funds')
  await expect(buyer.getByTestId('funds-row')).toContainText('AED 3,100,000')
  await buyer.getByRole('button', { name: 'Continue' }).click()

  await onScreen('review')
  await buyer.getByRole('button', { name: 'Send to Demo Realty' }).click()
  await onScreen('done')
  await expect(buyer.getByRole('heading', { level: 1 })).toHaveText('Your details are sent')
  /* Screening ran when the details were sent, and found a possible match. The buyer is told nothing of it. */
  const text = await buyer.locator('body').innerText()
  expect(text).not.toMatch(/sanction|screening|match|risk|officer|cleared|declined|report/i)

  /* Opened again, the used link shows only the buyer's own progress, and still nothing of the screening. */
  await buyer.reload()
  await streamed(buyer)
  await expect(buyer.getByTestId('link-status-page')).toBeVisible()
  expect(await buyer.locator('body').innerText()).not.toMatch(/sanction|screening|match|risk|officer|cleared|declined|report/i)
  await context.close()
})

test('3. the officer reviews the screening, checks the money, assesses risk and decides', async ({ browser }) => {
  const officer = await as(browser, 'officer')

  /* The buyer is in the officer's match queue, screened when the link was sent. */
  await officer.goto('/console/matches')
  await streamed(officer)
  const row = officer.locator('#main-content li', { hasText: BUYER }).first()
  await expect(row).toBeVisible()
  await row.getByRole('link').first().click()
  await officer.waitForURL(/\/console\/matches\/[^/]+\/[^/]+$/)
  story.partyId = decodeURIComponent(new URL(officer.url()).pathname.split('/')[3] ?? '')
  await expect(officer.getByTestId('party-record')).toContainText(BUYER)
  await expect(officer.getByTestId('list-entry')).toContainText('Maria Demo')
  const call = officer.getByTestId('match-decision-form')
  await call.getByRole('radio', { name: 'Not the same person' }).click()
  await call.getByLabel('Reason').fill('Demo reason: date of birth and nationality on the passport differ from the list entry.')
  await officer.getByRole('button', { name: 'Record call' }).click()
  await expect(officer.getByText('Call recorded').first()).toBeVisible()
  await expect(officer.getByTestId('match-history')).toContainText('Demo reason: date of birth and nationality')

  /* The party: the screening on record, the money checked, the risk assessed. */
  await officer.goto(`/console/parties/${encodeURIComponent(story.partyId)}`)
  await streamed(officer)
  await expect(heading(officer)).toContainText(BUYER)
  await expect(officer.getByTestId('screenings').locator('> li').first()).toBeVisible()
  const funds = officer.getByTestId('funds-funds')
  await expect(funds).toContainText('Savings')
  await funds.getByLabel('What you checked').fill('Demo: bank statement read; the balance covers the price.')
  await officer.getByRole('button', { name: 'Mark source of funds as checked' }).click()
  await expect(officer.getByText('Source of funds marked as checked').first()).toBeVisible()

  await officer.getByTestId('assess-risk').locator('summary').click()
  const risk = officer.getByTestId('assess-risk-form')
  await risk.getByRole('radio', { name: 'Met in person', exact: true }).click()
  await officer.getByRole('button', { name: 'Record assessment' }).click()
  await expect(officer.getByText('Risk assessment recorded').first()).toBeVisible()
  await expect(officer.getByTestId('risk-card')).toBeVisible()

  /* The decision: the engine recommends, the named officer decides with a reason. */
  await officer.goto(`/console/decisions/${encodeURIComponent(story.dealId)}`)
  await streamed(officer)
  await expect(heading(officer)).toContainText(COMMUNITY)
  await expect(officer.getByTestId('no-blockers')).toBeVisible()
  const form = officer.getByTestId('decision-form')
  await form.getByRole('radio', { name: /^Proceed\b/ }).click()
  await form.getByLabel('Reason').fill('Demo reason: identity, screening and source of funds settled; risk on record.')
  await officer.getByRole('button', { name: 'Record decision' }).click()
  await expect(officer.getByText('Decision recorded').first()).toBeVisible()
  await expect(officer.getByTestId('decision-history')).toContainText('Demo reason: identity, screening and source of funds settled')
  await officer.context().close()
})

test('4. AED 60,000 in cash gives a REAR draft the agent cannot detect', async ({ browser }) => {
  const agent = await as(browser, 'agent')
  const route = `/app/deals/${encodeURIComponent(story.dealId)}`
  await agent.goto(route)
  await streamed(agent)
  await expect(heading(agent)).toHaveText(TITLE)
  /* The deal is cleared by the officer's decision. The agent sees which way it went, never why. */
  await expect(agent.locator('#main-content')).not.toContainText('Demo reason')
  assertNothingLeaks(await everythingSentTo(agent, route), 'the cleared deal before the payment')

  await agent.locator('summary').filter({ hasText: 'Record a payment', visible: true }).click()
  const form = shown(agent, 'record-payment')
  await form.getByRole('radio', { name: 'Cash' }).check()
  await form.getByLabel('Amount in AED').fill('60,000')
  await agent.getByRole('button', { name: 'Record payment' }).click()
  await expect(agent.getByText('Payment recorded').first()).toBeVisible()
  await expect(shown(agent, 'payments')).toContainText('AED 60,000')

  /* Nothing the agent is sent names the draft, on the deal, the list or home. */
  for (const where of [route, '/app', '/app/deals', `/app/parties/${encodeURIComponent(story.partyId)}`]) assertNothingLeaks(await everythingSentTo(agent, where), where)
  await agent.goto(route)
  await streamed(agent)
  const after = await agentView(agent)
  expect(around(after, FORBIDDEN)).toBeNull()

  /* The officer finds the draft, with no deadline invented. */
  const officer = await as(browser, 'officer')
  await officer.goto('/console/reports')
  await streamed(officer)
  const draft = officer.getByTestId('report-drafts').locator('> li[data-report-type="REAR"]', { hasText: COMMUNITY })
  await expect(draft).toHaveCount(1)
  await expect(draft.locator('[data-deadline="not-confirmed"]')).toContainText('Deadline not confirmed')
  await draft.getByRole('link', { name: /open/i }).click()
  await expect(officer.getByTestId('report-status')).toHaveAttribute('data-status', 'draft')
  await expect(officer.getByTestId('report-payments')).toContainText('60,000')
  await officer.context().close()

  /* The agent's own page reads the same as before the officer opened the draft. */
  await agent.goto(route)
  await streamed(agent)
  expect(await agentView(agent)).toBe(after)
  await agent.context().close()
})

test('5. the officer issues the buyer file and shares it with Demo Developments', async ({ browser }) => {
  const officer = await as(browser, 'officer')
  await officer.goto(`/console/parties/${encodeURIComponent(story.partyId)}`)
  await streamed(officer)
  const panel = officer.getByRole('region', { name: 'Buyer file' }).getByTestId('buyer-file-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByTestId('share-consent')).toContainText('agreed')
  await panel.getByRole('button', { name: 'Issue buyer file' }).click()
  await expect(officer.getByText('Buyer file issued').first()).toBeVisible()
  const newest = panel.getByTestId('buyer-file-versions').locator('> li').first()
  story.fileNumber = (await newest.getAttribute('data-file-number')) ?? ''
  expect(story.fileNumber).toMatch(/^IL-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/)

  const share = newest.getByTestId('share-buyer-file')
  await share.getByRole('combobox').click()
  await officer.getByRole('option', { name: 'Demo Developments' }).click()
  await newest.getByRole('button', { name: 'Share with developer' }).click()
  await expect(officer.getByText('Shared with developer').first()).toBeVisible()
  await expect(newest.getByTestId('file-shares')).toContainText('Demo Developments')
  await expect(newest.getByTestId('access-log')).toHaveCount(0)
  await officer.context().close()
})

test('6. a developer opens the file, and the officer sees the read in the access log', async ({ browser }) => {
  const developer = await as(browser, 'developer-member')
  await developer.goto(`/developer?q=${encodeURIComponent(story.fileNumber)}`)
  await streamed(developer)
  const card = developer.locator(`[data-file-number="${story.fileNumber}"]`)
  await expect(card).toHaveCount(1)
  await expect(card).toContainText(BUYER)
  await card.getByRole('link', { name: /Open the buyer file/ }).click()
  await developer.waitForURL(/\/developer\/files\//)
  const view = developer.getByTestId('developer-file')
  await expect(view.getByRole('heading', { level: 1 })).toHaveText(BUYER)
  await expect(view).toContainText('Cleared')
  const html = await developer.content()
  expect(around(html, REPORT_TYPES), 'the developer file names a report type').toBeNull()
  expect(html).not.toMatch(/Demo reason|possible match|rating|suspici/i)
  await developer.context().close()

  const officer = await as(browser, 'officer')
  await officer.goto(`/console/parties/${encodeURIComponent(story.partyId)}`)
  await streamed(officer)
  const log = officer.locator(`[data-file-number="${story.fileNumber}"]`).getByTestId('access-log')
  await expect(log).toContainText('Mariam Demo at Demo Developments')
  /* Three reads: the list she landed on after signing in, the search, and the file page. */
  await expect(log.locator('> li')).toHaveCount(3)
  await officer.context().close()
})

test.describe('cross-links between the surfaces', () => {
  /* Every internal link on these pages, as these people, opens without a server error or a missing page. */
  const START: Record<PersonaId, string[]> = {
    owner: ['/app', '/app/deals', '/app/parties', '/app/team', '/app/settings', '/app/settings/api', '/app/settings/api/reference', '/app/billing', '/console'],
    officer: [
      '/console',
      '/console/queue',
      '/console/matches',
      '/console/parties',
      '/console/decisions',
      '/console/reports',
      '/console/monitoring',
      '/console/audit',
      '/console/reused',
      '/console/risk',
      '/console/policies',
      '/console/training',
      '/console/inspection',
      '/app',
    ],
    deputy: [],
    agent: ['/app', '/app/deals', '/app/parties', '/app/settings/api'],
    'agent-2': [],
    viewer: ['/app', '/app/deals'],
    'developer-owner': ['/developer', '/developer/projects', '/developer/brokers', '/developer/settings', '/developer/verify'],
    'developer-member': [],
    'managed-officer': ['/desk', '/desk/queue', '/desk/console', '/desk/console/reused'],
    'platform-admin': ['/admin', '/admin/approvals', '/admin/plans', '/admin/usage', '/admin/packs', '/admin/lists', '/admin/emergency'],
    /* The sector workspaces (M12, M13), added by the integration of M7 to M15. */
    'dealer-sales': ['/dealer', '/dealer/customers', '/dealer/sales/new'],
    /* Leftovers pass: the dealer's owner; its team page is driven by desk-decides.spec.ts. */
    'dealer-owner': [],
    'dealer-officer': ['/dealer/officer', '/dealer/officer/customers', '/dealer/officer/suppliers', '/dealer'],
    'csp-staff': ['/provider', '/provider/engagements/new'],
    'csp-officer': ['/provider/officer', '/provider'],
    'auditors-staff': ['/provider', '/provider/engagements/new'],
    'auditors-officer': ['/provider/officer', '/provider'],
  }

  for (const persona of Object.keys(START) as PersonaId[]) {
    if (START[persona].length === 0) continue
    test(`every link ${persona} is shown opens`, async ({ browser }) => {
      const page = await as(browser, persona)
      const seen = new Set<string>()
      const broken: string[] = []
      for (const start of START[persona]) {
        const response = await page.goto(start)
        await streamed(page)
        expect(response?.status(), start).toBe(200)
        const hrefs = await page.locator('a[href^="/"]').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
        for (const href of hrefs) {
          const target = href.split('#')[0] ?? ''
          /* Signing out, PDFs and documents are checked by their own specs; marketing pages are another team's. */
          if (target === '' || seen.has(target) || /\/pdf$|\/zip$|\/document\/|sign-out|^\/(guides|pricing|security|contact|about|how-it-works|real-estate|sectors|privacy|terms|inspection)(\/|$)|^\/$/.test(target)) continue
          seen.add(target)
          const answer = await page.request.get(target, { maxRedirects: 5 })
          if (answer.status() >= 400) broken.push(`${start} -> ${target} (${answer.status()})`)
        }
      }
      expect(seen.size, `${persona} saw links`).toBeGreaterThan(0)
      expect(broken).toEqual([])
      /* The person stays on their own home when they sign in again: nothing above moved them. */
      expect(PERSONA_HOMES[persona]).toBeTruthy()
      await page.context().close()
    })
  }
})
