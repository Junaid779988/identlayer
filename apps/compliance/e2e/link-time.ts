/**
 * The link time model and walk, shared by e2e/buyer-time.spec.ts (a real
 * estate buyer) and e2e/sector-time.spec.ts (a dealer's customer, a corporate
 * services client and an accounting client; payloads pass, 11 December 2026).
 * Moved here from buyer-time.spec.ts unchanged, so every sector is timed by
 * the same model: see the top of buyer-time.spec.ts for what is counted and
 * why.
 *
 * Throttling uses the Chrome DevTools Protocol: Network.emulateNetworkConditions
 * (latency in ms, throughput in bytes a second) and Emulation.setCPUThrottlingRate
 * (a slowdown factor), as typed in playwright-core/types/protocol.d.ts
 * (playwright-core 1.63.0). The figures in SLOW_4G are our own model of a slow
 * mobile connection, not a preset from any other tool.
 */
import { expect as baseExpect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import type { SectorPackId } from '@identlayer/core'
import { MODELLED_LINK_MINUTES, WAIT_TOLERANCE_MINUTES, type ModelledLink, type TimedLinkParty } from '../src/components/link/link-minutes'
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
  /**
   * Passing an owner's own link on (timing pass, 11 December 2026): switching
   * to a messaging app, finding the owner, pasting the copied link and
   * sending it. The tap on "Copy link" is counted apart, as a tap.
   */
  pass: 30,
} as const

/**
 * The identity step counts what the identity screen itself promises (link.json,
 * identity.time, "Takes about N minutes."), read from the screen as it renders,
 * so a longer promise there adds to the total. The WebSDK is not timed here.
 */
const IDENTITY_PROMISE = /Takes about (\d+) minutes?\./
export const LIMIT_SECONDS = 10 * 60

/** Our model of a slow mobile connection and a mid-range phone's processor. */
export const SLOW_4G = { latency: 400, downloadThroughput: (1.5 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8, cpu: 4 } as const

const PDF = Buffer.from('%PDF-1.4\n% Demo bank statement for the link time tests. This file is synthetic.\n')

const expect = baseExpect.configure({ timeout: 60_000 })

export class Stopwatch {
  readonly steps: Array<{ step: string; kind: 'read' | 'type' | 'tap' | 'file' | 'identity' | 'pass' | 'wait'; seconds: number }> = []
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
      /*
       * A select's options are not read until it is opened: its trigger shows the value. The native select a Radix
       * Select keeps for forms is visually hidden but laid out, so innerText gives every option (countries pass,
       * 11 December 2026: the country pickers would have counted about 250 country names each).
       */
      root.querySelectorAll<HTMLSelectElement>('select').forEach((node) => (all = all.replace(node.innerText, '')))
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
  /** Passing an owner's own link on, outside the app (HUMAN.pass). */
  pass(name: string) {
    this.add(`pass ${name} their link`, 'pass', HUMAN.pass)
  }
  /** The identity step: the screen's promise for the whole step, less the reading of the screen already counted. */
  identity(promisedSeconds: number) {
    const read = this.steps.at(-1)
    const counted = read?.kind === 'read' ? read.seconds : 0
    this.add('the identity check itself (not timed here)', 'identity', Math.max(0, promisedSeconds - counted))
  }
}

/** One party's link, with what they type as their one source of money. */
export interface TimedParty {
  name: string
  token: string
  /** The organisation the send button names: "Send to {organisation}". */
  organisation: string
  /**
   * Their one source of money. Absent for an owner's own link, which has no
   * money step (core linkFlowSteps: funds only when the role is not `owner`).
   */
  source?: { kind: string; amount: string; detail: string }
  /**
   * A company's owners, each a person, added on the owners screen with their
   * share; each owner's own link is copied and passed on (timing pass).
   */
  owners?: Array<{ name: string; share: string }>
  /**
   * A trust's people (trusts pass, 11 December 2026), each a person, added on
   * the owners screen by role with no share; each one's own link is copied
   * and passed on as an owner's is. Then, when given, its beneficiaries
   * described as a group.
   */
  trustParties?: Array<{ name: string; role: 'Trustee' | 'Settlor' | 'Beneficiary' | 'Protector' }>
  beneficiaryGroup?: string
}

/** What one timed walk came to. */
export interface LinkTime {
  clock: Stopwatch
  /** The welcome screen's "It takes about N minutes", or null where its line gives no number (a company or trust named as an owner). */
  promisedMinutes: number | null
  summary: string
  /** Each owner's own link, as the owners screen showed it once, in the order the owners were added. */
  ownerLinks: Array<{ name: string; url: string }>
}

/** Our model of a slow connection and a mid-range phone, on this page's browser. Chromium only. */
export async function throttle(context: BrowserContext, page: Page): Promise<void> {
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: SLOW_4G.latency, downloadThroughput: SLOW_4G.downloadThroughput, uploadThroughput: SLOW_4G.uploadThroughput })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW_4G.cpu })
}

/**
 * Walks the whole link (welcome, consent, identity, a company's owners when
 * given, one source of money with one document when given, review, send) and
 * times it. Sent is finished: the done screen is not counted. An individual
 * walks welcome to send with one source; a company adds its owners, each a
 * person, and passes each their own link; an owner's own link has no owners
 * or money step (timing pass, 11 December 2026).
 */
export async function walkLink(page: Page, party: TimedParty): Promise<LinkTime> {
  const clock = new Stopwatch()
  const flow = page.getByTestId('link-flow')
  const screen = (name: string) => expect(flow).toHaveAttribute('data-screen', name)

  /* The person taps the link in their message. */
  await clock.wait('open the link', async () => {
    await page.goto(`/l/${party.token}`)
    await streamed(page)
    await expect(flow).toHaveAttribute('data-ready', 'true')
  })
  await screen('welcome')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Hello ${party.name}`)
  const promise = (await flow.innerText()).match(/It takes about (\d+) minutes\./)
  const promisedMinutes = promise === null ? null : Number(promise[1])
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
  const ownerLinks: LinkTime['ownerLinks'] = []
  const hasOwnersStep = party.owners !== undefined || party.trustParties !== undefined
  const after = hasOwnersStep ? 'owners' : party.source !== undefined ? 'funds' : 'review'
  await clock.wait(`to ${after}`, async () => {
    await clock.tap(page.getByRole('button', { name: 'Continue' }))
    await screen(after)
  })

  /* The link holder copies a person's own link, shown once, and passes it on outside the app. */
  const passOn = async (name: string) => {
    const box = page.getByTestId('owner-link').filter({ hasText: `${name} must confirm their own identity.` })
    await expect(box).toBeVisible()
    await clock.read(page, `owners with ${name}`)
    ownerLinks.push({ name, url: await box.getByTestId('owner-link-url').inputValue() })
    await clock.tap(box.getByRole('button', { name: 'Copy link' }), 'copy the link')
    await expect(box.getByRole('button', { name: 'Link copied' })).toBeVisible()
    clock.pass(name)
  }

  if (party.trustParties !== undefined) {
    await clock.read(page, 'owners')
    for (const person of party.trustParties) {
      await clock.wait('to the form', async () => {
        await clock.tap(page.getByRole('button', { name: 'Add someone', exact: true }))
        await screen('ownerForm')
      })
      await clock.read(page, `trust form (${person.name})`)
      await clock.tap(page.getByRole('radio', { name: person.role, exact: true }))
      await clock.type(page.getByLabel('Full name'), person.name)
      await clock.wait('save the person', async () => {
        await clock.tap(page.getByRole('button', { name: 'Add', exact: true }))
        await screen('owners')
      })
      await passOn(person.name)
    }
    if (party.beneficiaryGroup !== undefined) {
      await clock.wait('to the group form', async () => {
        await clock.tap(page.getByRole('button', { name: 'Describe the beneficiaries as a group' }))
        await screen('groupForm')
      })
      await clock.read(page, 'group form')
      await clock.type(page.getByLabel('The group of beneficiaries'), party.beneficiaryGroup)
      await clock.wait('save the group', async () => {
        await clock.tap(page.getByRole('button', { name: 'Save the group' }))
        await screen('owners')
      })
      await clock.read(page, 'owners with the group')
    }
    const next = party.source !== undefined ? 'funds' : 'review'
    await clock.wait(`to ${next}`, async () => {
      await clock.tap(page.getByRole('button', { name: 'Continue' }))
      await screen(next)
    })
  }

  if (party.owners !== undefined) {
    await clock.read(page, 'owners')
    for (const owner of party.owners) {
      await clock.wait('to the owner form', async () => {
        await clock.tap(page.getByRole('button', { name: /^Add (an|another) owner$/ }).first())
        await screen('ownerForm')
      })
      await clock.read(page, `owner form (${owner.name})`)
      await clock.type(page.getByLabel('Full name'), owner.name)
      await clock.type(page.getByLabel('Share they own, in percent'), owner.share)
      await clock.wait('save the owner', async () => {
        await clock.tap(page.getByRole('button', { name: 'Add owner' }))
        await screen('owners')
      })
      /* The owner's row and their own link, shown once: read, copied, and passed on outside the app. */
      const box = page.getByTestId('owner-link').filter({ hasText: `${owner.name} must confirm their own identity.` })
      await expect(box).toBeVisible()
      await clock.read(page, `owners with ${owner.name}`)
      ownerLinks.push({ name: owner.name, url: await box.getByTestId('owner-link-url').inputValue() })
      await clock.tap(box.getByRole('button', { name: 'Copy link' }), 'copy the link')
      await expect(box.getByRole('button', { name: 'Link copied' })).toBeVisible()
      clock.pass(owner.name)
    }
    const next = party.source !== undefined ? 'funds' : 'review'
    await clock.wait(`to ${next}`, async () => {
      await clock.tap(page.getByRole('button', { name: 'Continue' }))
      await screen(next)
    })
  }

  if (party.source !== undefined) {
    const source = party.source
    await clock.read(page, 'source of funds')
    await clock.wait('to the source form', async () => {
      await clock.tap(page.getByRole('button', { name: 'Add a source' }))
      await screen('fundsForm')
    })
    await clock.read(page, 'source form')
    await clock.tap(page.getByRole('combobox', { name: 'What kind of source is it?' }))
    await clock.tap(page.getByRole('option', { name: source.kind }))
    await clock.type(page.getByLabel('Amount in AED'), source.amount)
    await clock.type(page.getByLabel('Tell us a little more'), source.detail)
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
  }

  await clock.read(page, 'review')
  await clock.wait('send', async () => {
    await clock.tap(page.getByRole('button', { name: `Send to ${party.organisation}` }))
    await screen('done')
  })
  /* Sent is finished: the done screen is not counted. */
  await expect(page.getByTestId('link-done')).toBeVisible()

  const minutes = (seconds: number) => (seconds / 60).toFixed(1)
  const passing = clock.total('pass') > 0 ? `, passing owners their links ${minutes(clock.total('pass'))}` : ''
  const person = clock.seconds - clock.total('wait')
  const summary = `modelled ${minutes(clock.seconds)} min (the person ${minutes(person)}): read ${minutes(clock.total('read'))}, type ${minutes(clock.total('type'))}, tap ${minutes(clock.total('tap'))}, file ${minutes(clock.total('file'))}, identity ${minutes(clock.total('identity'))}${passing}, waiting on slow 4G ${minutes(clock.total('wait'))}; welcome says ${promisedMinutes === null ? 'no number' : `${String(promisedMinutes)} min`}`
  return { clock, promisedMinutes, summary, ownerLinks }
}

/**
 * Say what is true (sector link timing, 11 December 2026): the welcome
 * screen's promise is the model rounded up to the minute, not a safe
 * overstatement, and both are the figure recorded for this sector and party
 * in src/components/link/link-minutes.ts, which welcome-minutes.test.tsx
 * holds the copy to in the default checks.
 */
export function promiseIsTheModel(time: LinkTime, pack: SectorPackId, party: TimedLinkParty): void {
  heldToRecord(time, MODELLED_LINK_MINUTES[pack][party], `${pack} ${party}`)
}

/** The model printed to the tenth, as the summary prints it. */
const tenth = (seconds: number) => Number((seconds / 60).toFixed(1))

/**
 * Copy pass (11 December 2026): a walk is held to its record to the tenth, not only to the whole minute. The
 * person's part (everything but the real waits) is the same on every run of an unchanged flow, so it must print
 * the recorded `person` tenth exactly; the total must print within WAIT_TOLERANCE_MINUTES of the recorded
 * `modelled` tenth, as the waits on the throttled connection move by run. Where the welcome screen gives a number,
 * it must be the record's promise and the total rounded up; where its line gives none, the record says so.
 */
export function heldToRecord(time: LinkTime, recorded: ModelledLink<number | null>, who: string): void {
  const { clock, promisedMinutes, summary } = time
  /* LINK_TIME_RECORD=1 walks and prints without holding the walk to its record: for re-recording link-minutes.ts after a flow or copy change. */
  if (process.env['LINK_TIME_RECORD']) return
  const person = clock.seconds - clock.total('wait')
  baseExpect(tenth(person), `link-minutes.ts records the person's part of ${who} as ${String(recorded.person)} min: ${summary}`).toBe(recorded.person)
  baseExpect(Math.abs(tenth(clock.seconds) - recorded.modelled), `link-minutes.ts records ${who} as ${String(recorded.modelled)} min, within ${String(WAIT_TOLERANCE_MINUTES)}: ${summary}`).toBeLessThanOrEqual(WAIT_TOLERANCE_MINUTES + 1e-9)
  baseExpect(promisedMinutes, `link-minutes.ts records the welcome screen's number for ${who}: ${summary}`).toBe(recorded.promise)
  if (promisedMinutes === null) return
  baseExpect(promisedMinutes * 60, `the welcome screen promises less than the model: ${summary}`).toBeGreaterThanOrEqual(clock.seconds)
  baseExpect(promisedMinutes, `the welcome screen promises more than the model, rounded up: ${summary}`).toBe(Math.ceil(clock.seconds / 60))
}

/** Prints the walk's model and its steps, for docs/STATUS.md and link-minutes.ts. */
export function printWalk(who: string, time: LinkTime): void {
  console.log(`${who}: ${time.summary}`)
  for (const step of time.clock.steps) console.log(`  ${step.seconds.toFixed(1).padStart(6)} s  ${step.step}`)
}
