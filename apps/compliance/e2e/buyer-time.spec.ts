/**
 * Brief section 1, success measure: "An overseas buyer finishes on a phone in
 * under 10 minutes." This walks the whole buyer link (welcome, consent,
 * identity, source of funds with one document, review, send) at 390 px on a
 * phone-class device, over a throttled connection, and times it twice:
 *
 * - the real time each wait for the app took, over the throttled connection;
 * - the time a person would take to read and type, from a fixed model of a
 *   careful first-time buyer reading English on a phone (HUMAN, below).
 *
 * The model is ours, not a measurement. Reading is counted from the words on
 * each screen as it renders (a line already read on an earlier screen, such as
 * the step bar, is not read again), and typing from the characters typed, so longer
 * copy, a new field or a new screen all add to the total. The total must stay
 * under 10 minutes, and the welcome screen's own promise ("It takes about N
 * minutes") must be the total rounded up to the minute, and under 10.
 *
 * The identity check is the Sumsub WebSDK in production. It has never run
 * here (open questions 148 and 191), so the identity step counts as
 * the time the identity screen itself promises for the step ("Takes about
 * 3 minutes"), read from the screen: reading that screen and the check
 * together. The simulator's own panel is not read.
 *
 * Throttling uses the Chrome DevTools Protocol: Network.emulateNetworkConditions
 * (latency in ms, throughput in bytes a second) and Emulation.setCPUThrottlingRate
 * (a slowdown factor), as typed in playwright-core/types/protocol.d.ts
 * (playwright-core 1.63.0). The figures in SLOW_4G are our own model of a slow
 * mobile connection, not a preset from any other tool.
 *
 * It runs on a production build, on its own port and data directory:
 *
 *   NEXT_DIST_DIR=.next-buyer-time node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/buyer-time-fixtures.ts && node_modules/.bin/next start -p 3382'
 *   E2E_PORT=3382 E2E_DATA_NAME=buyer-time-e2e NEXT_DIST_DIR=.next-buyer-time E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=buyer-time
 *
 * BUYER_TIME_LINES=1 prints the lines counted as read on each screen.
 */
import { expect as baseExpect, test, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { streamed } from './helpers'

/** Seconds a careful first-time buyer takes on a phone. Our model, not a measurement. */
export const HUMAN = {
  /** Reading English, which may not be the buyer's first language: 150 words a minute. */
  wordsPerSecond: 150 / 60,
  /** Taking in a new screen before reading it. */
  look: 3,
  /** Finding a field and typing into it on a phone keyboard: 8 s, plus 1.5 characters a second. */
  field: (text: string) => 8 + text.length / 1.5,
  /** Finding and tapping a button, a box or an option. */
  tap: 3,
  /** Finding a statement on the phone, or photographing it, and choosing it. */
  file: 60,
} as const

/**
 * The identity step counts what the identity screen itself promises (link.json,
 * identity.time, "Takes about N minutes."), read from the screen as it renders,
 * so a longer promise there adds to the total. The WebSDK is not timed here.
 */
const IDENTITY_PROMISE = /Takes about (\d+) minutes?\./
export const LIMIT_SECONDS = 10 * 60

/** Our model of a slow mobile connection and a mid-range phone's processor. */
const SLOW_4G = { latency: 400, downloadThroughput: (1.5 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8, cpu: 4 } as const

const PDF = Buffer.from('%PDF-1.4\n% Demo bank statement for the buyer time test. This file is synthetic.\n')

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
test.setTimeout(300_000)
const expect = baseExpect.configure({ timeout: 60_000 })

class Stopwatch {
  readonly steps: Array<{ step: string; kind: 'read' | 'type' | 'tap' | 'file' | 'identity' | 'wait'; seconds: number }> = []
  get seconds() {
    return this.steps.reduce((sum, step) => sum + step.seconds, 0)
  }
  total(kind: Stopwatch['steps'][number]['kind']) {
    return this.steps.filter((step) => step.kind === kind).reduce((sum, step) => sum + step.seconds, 0)
  }
  private add(step: string, kind: Stopwatch['steps'][number]['kind'], seconds: number) {
    this.steps.push({ step, kind, seconds })
  }
  /** Real time for the app to answer, over the throttled connection. */
  async wait<T>(step: string, work: () => Promise<T>): Promise<T> {
    const started = Date.now()
    const result = await work()
    this.add(step, 'wait', (Date.now() - started) / 1000)
    return result
  }
  /** Lines already read on an earlier screen (the step bar, the saved-progress line): read once, not again. */
  private readonly seen = new Set<string>()
  /** Reads what the buyer sees on this screen that they have not read before, less anything only the demo shows. */
  async read(page: Page, screen: string, skip: string[] = []) {
    /* innerText of the live page, laid out, so lines are lines and hidden parts are left out. */
    const text = await page.getByTestId('link-flow').evaluate((root, hidden) => {
      let all = (root as HTMLElement).innerText
      for (const id of hidden) root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`).forEach((node) => (all = all.replace(node.innerText, '')))
      return all
    }, skip)
    const fresh = text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !this.seen.has(line))
    for (const line of fresh) this.seen.add(line)
    if (process.env['BUYER_TIME_LINES']) console.log(`--- ${screen}\n${fresh.join('\n')}`)
    const words = fresh.join(' ').split(/\s+/).filter(Boolean).length
    this.add(`read ${screen} (${String(words)} words)`, 'read', HUMAN.look + words / HUMAN.wordsPerSecond)
  }
  async type(field: Locator, text: string) {
    await field.fill(text)
    this.add('type', 'type', HUMAN.field(text))
  }
  async tap(target: Locator, step = 'tap') {
    await target.click()
    this.add(step, 'tap', HUMAN.tap)
  }
  async file(input: Locator, file: { name: string; mimeType: string; buffer: Buffer }) {
    await input.setInputFiles(file)
    this.add('choose a file', 'file', HUMAN.file)
  }
  /** The identity step: the screen's promise for the whole step, less the reading of the screen already counted. */
  identity(promisedSeconds: number) {
    const read = this.steps.at(-1)
    const counted = read?.kind === 'read' ? read.seconds : 0
    this.add('the identity check itself (not timed here)', 'identity', Math.max(0, promisedSeconds - counted))
  }
}

test('an overseas buyer finishes the link on a phone over slow 4G in under 10 minutes, and the welcome screen says how long', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
  const { buyer } = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'buyer-time-fixtures.json'), 'utf8')) as { buyer: { name: string; token: string } }
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.82' })
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: SLOW_4G.latency, downloadThroughput: SLOW_4G.downloadThroughput, uploadThroughput: SLOW_4G.uploadThroughput })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW_4G.cpu })

  const clock = new Stopwatch()
  const flow = page.getByTestId('link-flow')
  const screen = (name: string) => expect(flow).toHaveAttribute('data-screen', name)

  /* The buyer taps the link in their message. */
  await clock.wait('open the link', async () => {
    await page.goto(`/l/${buyer.token}`)
    await streamed(page)
    await expect(flow).toHaveAttribute('data-ready', 'true')
  })
  await screen('welcome')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Hello ${buyer.name}`)
  const promise = (await flow.innerText()).match(/It takes about (\d+) minutes\./)
  expect(promise, 'the welcome screen says how long it takes').not.toBeNull()
  const promisedMinutes = Number(promise?.[1])
  await clock.read(page, 'welcome')
  await clock.wait('to consent', async () => {
    await clock.tap(page.getByRole('button', { name: 'Start' }))
    await screen('consent')
  })

  await clock.read(page, 'consent')
  await clock.tap(page.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }))
  await clock.wait('to identity', async () => {
    await clock.tap(page.getByRole('button', { name: 'Agree and continue' }))
    await screen('identity')
  })

  const identityPromise = IDENTITY_PROMISE.exec(await flow.innerText())
  expect(identityPromise, 'the identity screen says how long the check takes').not.toBeNull()
  await clock.read(page, 'identity', ['identity-demo'])
  clock.identity(Number(identityPromise?.[1]) * 60)
  await clock.wait('identity result', async () => {
    await page.getByRole('button', { name: 'Pass', exact: true }).click()
    await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
  })
  await clock.wait('to source of funds', async () => {
    await clock.tap(page.getByRole('button', { name: 'Continue' }))
    await screen('funds')
  })

  await clock.read(page, 'source of funds')
  await clock.wait('to the source form', async () => {
    await clock.tap(page.getByRole('button', { name: 'Add a source' }))
    await screen('fundsForm')
  })
  await clock.read(page, 'source form')
  await clock.tap(page.getByRole('combobox', { name: 'What kind of source is it?' }))
  await clock.tap(page.getByRole('option', { name: 'Savings' }))
  await clock.type(page.getByLabel('Amount in AED'), '2,100,000')
  await clock.type(page.getByLabel('Tell us a little more'), 'Demo savings held at a demo bank in London.')
  await clock.wait('upload the statement', async () => {
    await clock.file(page.locator('input[type="file"]'), { name: 'demo-statement.pdf', mimeType: 'application/pdf', buffer: PDF })
    await expect(page.getByTestId('upload-row')).toHaveAttribute('data-status', 'done')
  })
  await clock.wait('save the source', async () => {
    await clock.tap(page.getByRole('button', { name: 'Save this source' }))
    await screen('funds')
  })
  await clock.read(page, 'sources listed')
  await clock.wait('to review', async () => {
    await clock.tap(page.getByRole('button', { name: 'Continue' }))
    await screen('review')
  })

  await clock.read(page, 'review')
  await clock.wait('send', async () => {
    await clock.tap(page.getByRole('button', { name: 'Send to Demo Realty' }))
    await screen('done')
  })
  /* Sent is finished: the done screen is not counted. */
  await expect(page.getByTestId('link-done')).toBeVisible()

  const minutes = (seconds: number) => (seconds / 60).toFixed(1)
  const summary = `modelled ${minutes(clock.seconds)} min: read ${minutes(clock.total('read'))}, type ${minutes(clock.total('type'))}, tap ${minutes(clock.total('tap'))}, file ${minutes(clock.total('file'))}, identity ${minutes(clock.total('identity'))}, waiting on slow 4G ${minutes(clock.total('wait'))}; welcome says ${String(promisedMinutes)} min`
  console.log(summary)
  for (const step of clock.steps) console.log(`  ${step.seconds.toFixed(1).padStart(6)} s  ${step.step}`)

  expect(clock.seconds, summary).toBeLessThan(LIMIT_SECONDS)
  expect(promisedMinutes * 60, `the welcome screen promises less than the model: ${summary}`).toBeGreaterThanOrEqual(clock.seconds)
  expect(promisedMinutes * 60, `the welcome screen promises the whole budget: ${summary}`).toBeLessThan(LIMIT_SECONDS)
  /* Say what is true: the promise is the model rounded up to the minute, not a safe overstatement. */
  expect(promisedMinutes, `the welcome screen promises more than the model, rounded up: ${summary}`).toBe(Math.ceil(clock.seconds / 60))
})
