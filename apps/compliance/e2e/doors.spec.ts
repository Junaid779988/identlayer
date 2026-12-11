/**
 * The doors pass, through the running app (11 December 2026):
 *
 * - Brief 16, "rate limits on public links", on the public doors the writer
 *   pass added: the walkthrough forms at /contact and /coming-next (one count
 *   for both), the invitation page /invite/[token] and its two actions (accept
 *   and join). With the test-only IDENTLAYER_TEST_DOOR_LIMIT=3
 *   (`src/server/test-door-limit.ts`, local mode only, refused at start in
 *   supabase mode) the per-address limit is 3, so the limited state is reached
 *   in a few tries. Each try writes its own made-up address in `x-real-ip`,
 *   the header the e2e server is told to trust (IDENTLAYER_CLIENT_IP_HEADER in
 *   playwright.config.ts, address pass), so every check has its own count. Over the limit each
 *   door shows only its wait words: no field problem, no refusal reason, no
 *   organisation, and nothing is sent.
 * - Brief 6.6, "Selected adds a 2px cobalt-500 outline": on the console queue
 *   another control on a card marks nothing; the card's own opening link does,
 *   by click or by Tab and Enter. Brief 6 asks for keyboard use in general
 *   (6.2 principle 7, "The console is keyboard-friendly"; 6.11, "Full keyboard
 *   paths through the console"), not for arrow keys on lists, so none is
 *   checked (question 273).
 * - Question 265: a brokerage with no officer (scripts/doors-fixtures.ts ends
 *   Demo Estates' desk officer assignment; onboarding always names an officer
 *   member, so the browser cannot make one). Its owner reads "Name a
 *   compliance officer before sending links" on the deal page, with the way
 *   to name one; its agent reads that none is named and to ask the owner; the
 *   link is still sent (the owner has not decided whether links should wait).
 *   A brokerage with an officer reads nothing.
 *
 * With DOORS_SHOTS=1 it also saves docs/screens/doors at 390 and 1440.
 *
 * It runs on its own server, port and data directory:
 *
 *   NEXT_DIST_DIR=.next-doors node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/doors-fixtures.ts && IDENTLAYER_TEST_DOOR_LIMIT=3 node_modules/.bin/next start -p 3383'
 *   E2E_PORT=3383 E2E_DATA_NAME=doors-e2e NEXT_DIST_DIR=.next-doors E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=doors
 */
import { expect, test, type Browser, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { signInAs, streamed, type PersonaId } from './helpers'

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

const SHOTS = process.env['DOORS_SHOTS'] === '1'
const ROOT = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'doors')
const MAX_BYTES = 1_500_000
const WIDTHS = [390, 1440] as const
/* IDENTLAYER_TEST_DOOR_LIMIT on this spec's server. */
const LIMIT = 3

const WALK_LIMITED = 'There have been too many requests from your connection. Wait a minute and send again. Nothing was sent.'
const NOTIFY_LIMITED = 'There have been too many requests from your connection. Wait a minute and try again.'
const INVITE_LIMITED = 'There have been too many tries from your connection. Wait a minute and try again.'

async function contextAt(browser: Browser, width: 390 | 1440, address?: string) {
  const context = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 900 },
    deviceScaleFactor: 2,
    locale: 'en-AE',
    timezoneId: 'Asia/Dubai',
    ...(address === undefined ? {} : { extraHTTPHeaders: { 'x-real-ip': address } }),
  })
  return { context, page: await context.newPage() }
}

async function open(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'networkidle' })
  await streamed(page)
}

async function shot(page: Page, name: string, width: number, fullPage = true): Promise<void> {
  if (!SHOTS) return
  fs.mkdirSync(ROOT, { recursive: true })
  const file = path.join(ROOT, `${name}-${String(width)}.png`)
  await page.screenshot({ path: file, fullPage, animations: 'disabled', caret: 'hide' })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

type Mail = { to: string | string[]; tag?: string; text?: string }
const outbox = (): Mail[] => {
  const file = path.join(E2E_DATA_DIR, 'outbox.json')
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Mail[]) : []
}
const walkthroughMails = (): number => outbox().filter((mail) => mail.tag === 'walkthrough_request').length

async function fillWalkthrough(page: Page, email: string): Promise<void> {
  const form = page.getByTestId('walkthrough-form')
  await form.getByLabel('Your name').fill('Demo Doors Visitor')
  await form.getByLabel('Work email').fill(email)
  await form.getByLabel('Brokerage name').fill('Demo Doors Realty')
  await form.getByRole('radio', { name: 'Mainland' }).check()
}

async function submitWalkthrough(page: Page): Promise<void> {
  await page.getByTestId('walkthrough-form').getByRole('button', { name: 'Request a walkthrough' }).click()
}

/** "Tell me when it is ready" on /coming-next, with this email. */
async function notify(page: Page, email: string): Promise<void> {
  await open(page, '/coming-next')
  const form = page.locator('form.ed-notify').first()
  await form.locator('input[name="sector"]').first().check()
  await form.locator('input[name="email"]').fill(email)
  await form.getByRole('button', { name: 'Tell me when it is ready' }).click()
}

test('brief 16: the walkthrough forms count together and, over the limit, say only to wait and send nothing', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width, `203.0.113.${String(width === 390 ? 10 : 11)}`)
    const before = walkthroughMails()
    /* Within the limit: /contact, /coming-next, /contact again, three tries on one count. */
    await open(page, '/contact')
    await fillWalkthrough(page, `demo.doors.${String(width)}@example.test`)
    await submitWalkthrough(page)
    await expect(page.getByTestId('walkthrough-sent')).toBeVisible()
    await notify(page, `demo.doors.notify.${String(width)}@example.test`)
    await expect(page.locator('.ed-notify-done').first()).toBeVisible()
    await open(page, '/contact')
    await fillWalkthrough(page, `demo.doors.again.${String(width)}@example.test`)
    await submitWalkthrough(page)
    await expect(page.getByTestId('walkthrough-sent')).toBeVisible()
    expect(walkthroughMails()).toBe(before + LIMIT)

    /* Over it: a good request reads only the wait line, and nothing is sent. */
    await open(page, '/contact')
    const form = page.getByTestId('walkthrough-form')
    await fillWalkthrough(page, `demo.doors.limited.${String(width)}@example.test`)
    await submitWalkthrough(page)
    await expect(form.getByRole('alert')).toHaveText(WALK_LIMITED)
    await expect(form.locator('[aria-invalid="true"]')).toHaveCount(0)
    await expect(page.getByTestId('walkthrough-sent')).toHaveCount(0)
    await form.getByRole('alert').scrollIntoViewIfNeeded()
    await shot(page, 'contact-limited', width, false)
    /* The hidden field a script fills reads "sent" within the limit; over it, the same wait line as anyone. */
    await open(page, '/contact')
    await fillWalkthrough(page, `demo.doors.trap.${String(width)}@example.test`)
    await page.getByTestId('walkthrough-form').locator('input[name="website"]').evaluate((input) => {
      ;(input as HTMLInputElement).value = 'https://demo.example.test'
    })
    await submitWalkthrough(page)
    await expect(page.getByTestId('walkthrough-form').getByRole('alert')).toHaveText(WALK_LIMITED)
    await expect(page.getByTestId('walkthrough-sent')).toHaveCount(0)

    /* /coming-next shares the count: over it already, with a good address or a bad one alike. */
    await notify(page, `demo.doors.notify.limited.${String(width)}@example.test`)
    const help = page.locator('form.ed-notify').first().getByRole('alert')
    await expect(help).toHaveText(NOTIFY_LIMITED)
    await help.scrollIntoViewIfNeeded()
    await shot(page, 'coming-next-limited', width, false)
    await notify(page, 'not an address')
    await expect(page.locator('form.ed-notify').first().getByRole('alert')).toHaveText(NOTIFY_LIMITED)
    expect(walkthroughMails(), 'nothing is sent over the limit').toBe(before + LIMIT)

    /* Another address has its own count. */
    const other = await contextAt(browser, width, `203.0.113.${String(width === 390 ? 20 : 21)}`)
    await open(other.page, '/contact')
    await fillWalkthrough(other.page, `demo.doors.other.${String(width)}@example.test`)
    await submitWalkthrough(other.page)
    await expect(other.page.getByTestId('walkthrough-sent')).toBeVisible()
    await other.context.close()
    await context.close()
  }
})

/** The invitation link in the newest email to `to`, from the run's outbox. */
function inviteLink(to: string): string {
  const mail = outbox().filter((item) => (Array.isArray(item.to) ? item.to : [item.to]).includes(to)).at(-1)
  const found = /\/invite\/([A-Za-z0-9_-]{43})/.exec(mail?.text ?? '')
  if (found === null) throw new Error(`No invitation link was sent to ${to}`)
  return `/invite/${found[1]}`
}

let link = ''
const INVITED = 'demo.doors.invited@example.test'

test('brief 16: the invitation page and its join action, over the limit, show only the wait words', async ({ browser }) => {
  /* The owner of Demo Realty invites an agent. */
  const owner = await contextAt(browser, 1440)
  await signInAs(owner.page, 'owner')
  await open(owner.page, '/app/team')
  const form = owner.page.getByTestId('invite').filter({ visible: true })
  await form.getByLabel('Email address').fill(INVITED)
  await form.getByLabel('Agent', { exact: true }).check()
  await owner.page.getByRole('button', { name: 'Send invitation' }).click()
  await expect(owner.page.getByText('Invitation sent').first()).toBeVisible()
  await owner.context.close()
  link = inviteLink(INVITED)

  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width, `198.51.100.${String(width === 390 ? 10 : 11)}`)
    /* Try 1: the page names the organisation. Try 2: a join with another address says why it was refused. */
    await open(page, link)
    await expect(page.getByTestId('invite-page')).toContainText('Demo Realty')
    const join = page.getByTestId('invite-join-form')
    await join.getByLabel('Your full name').fill('Demo Doors Stranger')
    await join.getByLabel('Work email').fill(`demo.doors.stranger.${String(width)}@example.test`)
    await join.getByRole('button', { name: 'Join the team' }).click()
    await expect(join.getByTestId('form-error')).toContainText('It was sent to another email address.')
    /* Try 3: the page again. Try 4: the same join is refused at the door, with the wait words only. */
    await open(page, link)
    const again = page.getByTestId('invite-join-form')
    await again.getByLabel('Your full name').fill('Demo Doors Stranger')
    await again.getByLabel('Work email').fill(`demo.doors.stranger.${String(width)}@example.test`)
    await again.getByRole('button', { name: 'Join the team' }).click()
    const error = again.getByTestId('form-error')
    await expect(error).toContainText(INVITE_LIMITED)
    await expect(error).not.toContainText('another email address')
    await expect(error.locator('li')).toHaveCount(1)
    await shot(page, 'invite-join-limited', width)

    /* Try 5 and on: the page reads "Too many tries" for the real token, an unknown one and a malformed one alike, naming nobody. */
    for (const url of [link, `/invite/${'x'.repeat(43)}`, '/invite/not-a-token']) {
      await open(page, url)
      await expect(page.getByTestId('invite-closed')).toHaveAttribute('data-state', 'rate_limited')
      await expect(page.locator('h1')).toHaveText('Too many tries')
      await expect(page.locator('#main-content')).not.toContainText('Demo Realty')
    }
    await shot(page, 'invite-limited', width)
    await context.close()
  }
})

async function signedInAt(browser: Browser, persona: PersonaId, width: 390 | 1440, address: string) {
  const made = await contextAt(browser, width, address)
  await signInAs(made.page, persona)
  return made
}

test('brief 16: the accept action, over the limit, accepts nothing and shows only the wait words', async ({ browser }) => {
  expect(link).not.toBe('')
  for (const width of WIDTHS) {
    const { context, page } = await signedInAt(browser, 'agent-2', width, `198.51.100.${String(width === 390 ? 20 : 21)}`)
    /* Try 1 and 2: within the limit a demo persona is refused for its address. */
    await open(page, link)
    const accept = page.getByTestId('invite-accept-form')
    await accept.getByRole('button', { name: 'Accept invitation' }).click()
    await expect(accept.getByTestId('form-error')).toContainText('It was sent to another email address.')
    /* Try 3: the page. Try 4: the same accept is refused at the door. */
    await open(page, link)
    const again = page.getByTestId('invite-accept-form')
    await again.getByRole('button', { name: 'Accept invitation' }).click()
    const error = again.getByTestId('form-error')
    await expect(error).toContainText(INVITE_LIMITED)
    await expect(error).not.toContainText('another email address')
    await shot(page, 'invite-accept-limited', width)
    await context.close()
  }
  /* The invitation still waits: nothing was accepted over the limit. */
  const owner = await contextAt(browser, 1440)
  await signInAs(owner.page, 'owner')
  await open(owner.page, '/app/team')
  await expect(owner.page.getByTestId('invitation').filter({ hasText: 'Waiting' }).first()).toBeVisible()
  await owner.context.close()
})

test('brief 6.6: only the card\'s own opening control marks it, by click or by Tab and Enter', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedInAt(browser, 'officer', width, `192.0.2.${String(width === 390 ? 10 : 11)}`)
    await open(page, '/console/queue')
    const queue = page.getByTestId('queue')
    const card = queue.locator('[data-open-key][data-kind="match_review"]').first()
    await expect(card).toBeVisible()
    await expect(queue.locator('[data-selected]')).toHaveCount(0)
    /* Another control on the card: a button and a link that open nothing. Neither marks the card. */
    await card.evaluate((element) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = 'Demo other control'
      button.setAttribute('data-testid', 'demo-other-button')
      const anchor = document.createElement('a')
      anchor.href = '#demo-other-link'
      anchor.textContent = 'Demo other link'
      anchor.setAttribute('data-testid', 'demo-other-link')
      /* Opens nothing: the click stays on the queue. */
      anchor.addEventListener('click', (event) => event.preventDefault())
      element.prepend(button, anchor)
    })
    await card.getByTestId('demo-other-button').click()
    await card.getByTestId('demo-other-link').click()
    await expect(queue.locator('[data-selected]')).toHaveCount(0)
    const stored = await page.evaluate(() => window.sessionStorage.getItem('identlayer.opened'))
    expect(stored === null || !stored.includes('/console/queue')).toBe(true)

    /* The opening link, reached with the keyboard and followed with Enter, marks it. */
    const key = (await card.getAttribute('data-open-key')) ?? ''
    await card.locator('[data-opens-record] a[href]').focus()
    await page.keyboard.press('Enter')
    await page.waitForURL((url) => url.pathname.startsWith('/console/matches/'))
    await streamed(page)
    const back = page.locator('#main-content a').filter({ hasText: 'Back to the queue' }).first()
    await back.focus()
    await page.keyboard.press('Enter')
    await page.waitForURL((url) => url.pathname === '/console/queue')
    await streamed(page)
    const selected = queue.locator(`[data-open-key="${key}"]`)
    await expect(selected).toHaveAttribute('data-selected', '')
    await expect(queue.locator('[data-selected]')).toHaveCount(1)
    await context.close()
  }
})

/** Signs in as a local account the doors fixtures made (scripts/doors-fixtures.ts), from the sign-in page's account list. */
async function signInAsAccount(page: Page, name: string): Promise<void> {
  await open(page, '/sign-in')
  await page.locator(`button[data-account="${name}"]`).click()
  await page.waitForURL((url) => url.pathname !== '/sign-in')
  await streamed(page)
}

/**
 * Demo Estates' setup is not finished, so its new owner lands on the team
 * step: go on, choose the plan, finish, as m6.spec.ts does.
 */
async function finishSetup(page: Page): Promise<void> {
  if (!new URL(page.url()).pathname.startsWith('/onboarding')) return
  await open(page, '/onboarding/team')
  /* "Later" with no team yet; Demo Estates has one, so the step offers "Continue". */
  const skip = page.getByTestId('team-skip')
  await ((await skip.count()) > 0 ? skip : page.locator('#main-content').getByRole('link', { name: 'Continue' })).click()
  await page.waitForURL('**/onboarding/plan')
  await streamed(page)
  const plan = page.getByTestId('plan-form')
  await plan.getByRole('radio', { name: /^Brokerage/ }).first().click()
  await plan.getByRole('button', { name: 'Save and continue' }).click()
  await page.waitForURL('**/onboarding/done')
  await streamed(page)
  await page.getByTestId('finish-onboarding').click()
  await page.waitForURL((url) => url.pathname === '/app')
  await streamed(page)
}

type DoorsFixtures = { orgName: string; owner: string; agent: string; dealId: string; buyer: string }
const fixtures = (): DoorsFixtures => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'doors-fixtures.json'), 'utf8')) as DoorsFixtures

test('question 265: with no officer named, the owner and the agent read why before sending a link, and can still send it', async ({ browser }) => {
  /* A brokerage with an officer: nothing to read. */
  const seeded = await signedInAt(browser, 'agent', 1440, '192.0.2.30')
  await open(seeded.page, '/app/deals')
  await seeded.page.locator('#main-content a[href^="/app/deals/"]').filter({ hasNotText: 'New deal' }).first().click()
  await seeded.page.waitForURL((url) => /^\/app\/deals\/[^/]+$/.test(url.pathname) && url.pathname !== '/app/deals/new')
  await streamed(seeded.page)
  await expect(seeded.page.getByTestId('deal-page')).toBeVisible()
  await expect(seeded.page.getByTestId('links-wait-for-officer')).toHaveCount(0)
  await seeded.context.close()

  const found = fixtures()
  const deal = `/app/deals/${found.dealId}`
  for (const width of WIDTHS) {
    /* The owner: the reason, and the way to name one. */
    const owner = await contextAt(browser, width, `192.0.2.${String(width === 390 ? 31 : 32)}`)
    await signInAsAccount(owner.page, found.owner)
    await finishSetup(owner.page)
    await open(owner.page, deal)
    const note = owner.page.getByTestId('links-wait-for-officer')
    await expect(note).toBeVisible()
    await expect(note).toContainText('Name a compliance officer before sending links')
    await expect(note).toContainText('Until one is named, a buyer or seller who opens their link cannot start their checks.')
    await expect(note.getByRole('link', { name: 'Name a compliance officer' })).toHaveAttribute('href', '/onboarding/officer')
    /* Neutral words only. */
    await expect(note).not.toContainText(/report|suspici|goAML/i)
    /* A card that shows on the mist page (doors review): its fill is not the page's, and it has a border. */
    const drawn = await note.evaluate((element) => {
      const own = getComputedStyle(element)
      let parent = element.parentElement
      while (parent !== null && ['rgba(0, 0, 0, 0)', 'transparent'].includes(getComputedStyle(parent).backgroundColor)) parent = parent.parentElement
      return { fill: own.backgroundColor, page: parent === null ? 'rgb(255, 255, 255)' : getComputedStyle(parent).backgroundColor, border: own.borderTopWidth }
    })
    expect(drawn.fill).not.toBe(drawn.page)
    expect(drawn.border).not.toBe('0px')
    await shot(owner.page, 'deal-no-officer-owner', width)
    await owner.context.close()

    /* The agent: the same reason, asked to ask the owner, and no way to name one. */
    const agent = await contextAt(browser, width, `192.0.2.${String(width === 390 ? 33 : 34)}`)
    await signInAsAccount(agent.page, found.agent)
    await open(agent.page, deal)
    const agentNote = agent.page.getByTestId('links-wait-for-officer')
    await expect(agentNote).toContainText('No compliance officer is named yet')
    await expect(agentNote).toContainText('Ask your owner to name one before you send links.')
    await expect(agentNote.getByRole('link')).toHaveCount(0)
    await expect(agentNote).not.toContainText(/report|suspici|goAML/i)
    await shot(agent.page, 'deal-no-officer-agent', width)

    /* Sending is not refused: whether links wait for an officer is the owner's question. */
    if (width === 1440) {
      const party = agent.page.getByTestId('deal-party').filter({ visible: true }).filter({ hasText: found.buyer })
      const send = party.getByTestId('send-link')
      await send.getByLabel('Their email address').fill('demo.doors.buyer@example.test')
      await send.getByRole('button', { name: 'Send link' }).click()
      await expect(agent.page.getByText('Link sent', { exact: true }).first()).toBeVisible()
    }
    await agent.context.close()
  }
})
