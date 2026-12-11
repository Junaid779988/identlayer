/**
 * Screenshots of the M7 to M14 surfaces, at 390 and 1440 wide and device scale
 * factor 2, into docs/screens/<surface>/. Each page gives its first screen and
 * then its key sections, each scrolled to the top of the viewport, rather than
 * one very tall full page, so every file stays well under 1.5 MB.
 *
 * Off unless GALLERY is set. Two runs against one production server with the
 * desk seed. The first, on a fresh seed, takes the empty states. The second
 * runs the programme and inspection specs first, so the same pages are shown
 * filled in:
 *
 *   NEXT_DIST_DIR=.next-gallery node_modules/.bin/next build
 *   CMD='IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3124'
 *   GALLERY=empty E2E_PORT=3124 E2E_DATA_NAME=gallery NEXT_DIST_DIR=.next-gallery E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=gallery
 *   GALLERY=filled E2E_PORT=3124 E2E_DATA_NAME=gallery NEXT_DIST_DIR=.next-gallery E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=programme --project=inspection --project=gallery
 *
 * A third run, on a fresh desk seed, takes the surfaces added after M14
 * (emergency access, raising a report from the record, the officer's
 * document read, the framed 404s):
 *
 *   GALLERY=recent E2E_PORT=3124 E2E_DATA_NAME=gallery NEXT_DIST_DIR=.next-gallery E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=gallery
 *
 * A fourth run, GALLERY=retake on a fresh desk seed, retakes the screens of
 * the console, account, files, workspace, api, the marketing site
 * (site-v2, site-sectors, their social cards) and the M1 style guide that
 * were taken before the stroke 1.75 icons (screens pass). Each is the full
 * page, or the window when the full page would pass 1.5 MB, under the name
 * it had; a few are one section or element, as they were:
 *
 *   GALLERY=retake E2E_PORT=3124 E2E_DATA_NAME=gallery NEXT_DIST_DIR=.next-gallery E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=gallery
 *
 * GALLERY_DIR changes the root folder (default docs/screens). GALLERY_NAMES
 * (comma separated) takes only the shots of the phase with those names;
 * `og-cards` among them takes the social cards (retake only).
 */
import { expect, test, type Browser, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { seedInfo, type PersonaId, streamed } from './helpers'

const PHASE = process.env['GALLERY'] ?? ''
const ROOT = path.resolve(process.env['GALLERY_DIR'] ?? path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens'))
const WIDTHS = [390, 1440] as const
const SCALE = 2

type Shot = {
  /** Folder under docs/screens. */
  dir: string
  name: string
  /** Who is signed in; null for a visitor who is not. */
  persona: PersonaId | null
  /** The address, or a step that gets there (the desk's client console needs a client chosen first). */
  go: string | ((page: Page) => Promise<void>)
  /** Headings (h2 text) or test ids of the sections to show after the first screen. */
  sections?: string[]
  /** Retake run: the full page, or the window when the full page would pass 1.5 MB. */
  full?: boolean
  /** Retake run: only this element, as an element screenshot. */
  crop?: string
  /** Retake run: a step after the page has loaded (open a menu, fill a form). */
  act?: (page: Page, width: number) => Promise<void>
  /** Retake run: one width only, and the file name for it (the M1 shell shots). */
  only?: { width: (typeof WIDTHS)[number]; file: string }
}

const MAX_BYTES = 1_500_000
/* The marketing film frozen at its end, and the scroll moment's runway flattened, as scripts/site/shoot.mjs does for a full page. */
const SITE_QUERY = '?t=16&p=1'
const FLATTEN = '.ed-pin{block-size:auto!important}.ed-stage{position:static!important;block-size:auto!important;padding-block:48px}'

test.describe.configure({ mode: 'serial' })
test.skip(PHASE !== 'empty' && PHASE !== 'filled' && PHASE !== 'recent' && PHASE !== 'retake', 'Set GALLERY=empty, GALLERY=filled, GALLERY=recent or GALLERY=retake to take the screenshots')

async function openDeskClient(page: Page, client: string, then: string): Promise<void> {
  await page.goto('/desk')
  await streamed(page)
  await page.locator(`[data-testid="clients"] li[data-client="${client}"]`).getByTestId('open-console').getByRole('button').click()
  await page.waitForURL('**/desk/console')
  if (then !== '/desk/console') {
    await page.goto(then)
    await streamed(page)
  }
}

async function firstHref(page: Page, from: string, prefix: string): Promise<string> {
  await page.goto(from)
  await streamed(page)
  await page.waitForLoadState('networkidle')
  const href = await page.locator(`#main-content a[href^="${prefix}"]`).first().getAttribute('href')
  return href ?? from
}

async function signIn(browser: Browser, persona: PersonaId | null, width: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: SCALE, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
  const page = await context.newPage()
  if (persona === null) return page
  await page.goto('/sign-in')
  await streamed(page)
  await page.locator(`button[data-persona="${persona}"]`).click()
  await page.waitForURL((url) => url.pathname !== '/sign-in', { timeout: 60_000 })
  return page
}

async function take(page: Page, shot: Shot, width: number): Promise<void> {
  const dir = path.join(ROOT, shot.dir)
  fs.mkdirSync(dir, { recursive: true })
  if (typeof shot.go === 'string') {
    await page.goto(shot.go)
    await streamed(page)
  } else {
    await shot.go(page)
    await streamed(page)
  }
  /* The calm 404 pages outside every surface have no rail, so their heading is not inside #main-content. */
  await expect(page.locator('#main-content h1, main h1').filter({ visible: true }).first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  /* Nothing moving, no caret, and the page's own top. */
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' })
  await page.evaluate(() => window.scrollTo(0, 0))
  if (shot.full === true || shot.crop !== undefined || shot.act !== undefined || shot.only !== undefined) {
    await retakeOne(page, shot, width, dir)
    return
  }
  await page.screenshot({ path: path.join(dir, `${shot.name}-${width}.png`) })
  for (const section of shot.sections ?? []) {
    /* A section is a test id, an element id written as #id, or the text of its h2. */
    const byId = section.startsWith('#') ? page.locator(section).filter({ visible: true }).first() : page.getByTestId(section).filter({ visible: true }).first()
    const target = (await byId.count()) > 0 || section.startsWith('#') ? byId : page.locator('#main-content h2').filter({ hasText: section, visible: true }).first()
    /* A section named here must be on the page. Skipping it quietly left a screenshot unwritten. */
    expect(await target.count(), `${shot.name}: section ${section}`).toBeGreaterThan(0)
    await target.evaluate((el) => {
      const top = el.getBoundingClientRect().top + window.scrollY
      window.scrollTo(0, Math.max(0, top - (window.innerWidth < 768 ? 96 : 32)))
    })
    const slug = section.replace(/-title$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    await page.screenshot({ path: path.join(dir, `${shot.name}-${slug}-${width}.png`) })
  }
}

/** One retake (GALLERY=retake): a full page that falls back to the window over 1.5 MB, or one element. Checks size and scale. */
async function retakeOne(page: Page, shot: Shot, width: number, dir: string): Promise<void> {
  if (shot.only !== undefined && shot.only.width !== width) return
  if (shot.act !== undefined) {
    await shot.act(page, width)
    await page.waitForTimeout(400)
  }
  const file = path.join(dir, shot.only?.file ?? `${shot.name}-${width}.png`)
  if (shot.crop !== undefined) {
    const element = page.locator(shot.crop).filter({ visible: true }).first()
    await element.scrollIntoViewIfNeeded()
    await element.screenshot({ path: file })
  } else {
    await page.screenshot({ path: file, fullPage: shot.full === true })
    if (fs.statSync(file).size >= MAX_BYTES) {
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: file })
    }
  }
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
  if (shot.crop === undefined) expect(fs.readFileSync(file).readUInt32BE(16), file).toBe(width * SCALE)
}

/** A row of this run's local store (the desk seed), for ids the seed file does not name. */
function storeRows<T>(collection: string): T[] {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'gallery', 'local.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { collections: Record<string, T[] | undefined> }
  return data.collections[collection] ?? []
}

/** The issued buyer file PDF shared with Demo Developments, as the seed stored it. */
function sharedPdf(): { fileId: string; pdf: Buffer } {
  const shares = storeRows<{ fileId: string; toOrgId: string }>('shares').filter((row) => row.toOrgId === 'org-demo-developments')
  const files = storeRows<{ id: string; kind: string; subjectId: string; storagePath: string }>('files')
  for (const share of shares) {
    const issued = files.find((row) => row.id === share.fileId)
    const rendition = files.find((row) => row.kind === 'buyer_file_pdf' && row.subjectId === share.fileId)
    if (issued === undefined || rendition === undefined) continue
    const stored = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'gallery', 'uploads', rendition.storagePath)
    /* The local disk keeps a rendition as a folder holding the PDF under its own name. */
    const pdf = fs.existsSync(stored) && fs.statSync(stored).isDirectory() ? fs.readdirSync(stored).find((name) => name.endsWith('.pdf')) : undefined
    if (pdf !== undefined) return { fileId: issued.id, pdf: fs.readFileSync(path.join(stored, pdf)) }
    if (fs.existsSync(stored) && fs.statSync(stored).isFile()) return { fileId: issued.id, pdf: fs.readFileSync(stored) }
  }
  throw new Error('The seed has no buyer file shared with Demo Developments')
}

async function verifyPdf(page: Page, pdf: Buffer, state: 'verified' | 'changed'): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({ name: 'file.pdf', mimeType: 'application/pdf', buffer: pdf })
  await page.getByRole('button', { name: 'Verify file' }).click()
  await expect(page.getByTestId('verify-result')).toHaveAttribute('data-state', state)
}

/**
 * The screens taken before the stroke 1.75 icons (docs/STATUS.md,
 * "Screenshots"), that a desk seed and a signed-in persona can reach. The
 * onboarding steps, the paused organisation and the admin pages are in
 * account.spec.ts (ACCOUNT_SHOTS); the supabase-mode second factor in
 * second-factor.spec.ts; the reuse step in reuse.spec.ts; the name
 * refusals in name-refusals.spec.ts; m2 in screens.spec.ts.
 */
function retakeShots(): Shot[] {
  const seed = seedInfo()
  const company = storeRows<{ id: string; orgId: string; kind: string }>('parties').find((row) => row.orgId === 'org-demo-realty' && row.kind === 'company')?.id ?? ''
  const shared = sharedPdf()
  const changed = Buffer.from(shared.pdf)
  const at = changed.indexOf('Demo')
  if (at <= 0) throw new Error('The issued PDF holds no "Demo" to change')
  changed[at] = 0x58
  const fileNumber = async (page: Page): Promise<string> => {
    await page.goto(`/developer/files/${encodeURIComponent(shared.fileId)}`)
    await streamed(page)
    const found = /IL-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}/.exec(await page.locator('#main-content').innerText())
    if (found === null) throw new Error('No file number on the developer file page')
    return found[0]
  }
  const site = (name: string, route: string, extra: Partial<Shot> = {}): Shot => ({
    dir: 'site-v2', name, persona: null, full: true,
    go: async (page) => {
      await page.goto(`${route}${SITE_QUERY}`)
      await streamed(page)
      await page.addStyleTag({ content: FLATTEN })
      await page.evaluate(() => document.fonts.ready)
    },
    ...extra,
  })
  const guides = ['beneficial-owners-25-percent', 'enhanced-checks-high-risk-countries', 'politically-exposed-persons', 'real-estate-activity-report', 'record-keeping-five-years', 'sanctions-screening', 'source-of-funds', 'str-and-sar', 'tipping-off', 'who-supervises-real-estate-brokers', 'dealer-report-55000-dirhams', 'company-service-providers-in-scope', 'accountants-in-scope']
  const drawings = ['enhanced-checks-high-risk-countries', 'politically-exposed-persons', 'str-and-sar', 'tipping-off', 'dealer-report-55000-dirhams', 'company-service-providers-in-scope', 'accountants-in-scope']
  /* A section shot scrolls under the site's sticky nav; leave the nav out of it (claims pass). */
  const noStickyNav = async (page: Page): Promise<void> => {
    await page.addStyleTag({ content: '.ed-nav{position:static!important}' })
  }
  const firstScreen = (dir: string, name: string, route: string): Shot => ({ dir, name, persona: null, go: route, act: async () => undefined })
  return [
    /* Account (M6, M9): pages a persona reaches on the seed. */
    { dir: 'account', name: 'billing', persona: 'owner', go: '/app/billing', full: true },
    { dir: 'account', name: 'desk', persona: 'managed-officer', go: '/desk', full: true },
    { dir: 'account', name: 'desk-queue', persona: 'managed-officer', go: '/desk/queue', full: true },
    { dir: 'account', name: 'desk-client', persona: 'managed-officer', go: async (page) => page.goto(await firstHref(page, '/desk', '/desk/clients/')).then(() => undefined), full: true },
    { dir: 'account', name: 'sign-in', persona: null, go: '/sign-in', full: true },
    { dir: 'account', name: 'sign-up', persona: null, go: '/sign-up', full: true },
    /* API reference (M14): its webhooks section, as the gallery takes a section. */
    { dir: 'api', name: 'app-settings-api-reference', persona: 'owner', go: '/app/settings/api/reference', sections: ['#webhooks'] },
    /* Console (M4). */
    { dir: 'console', name: 'console', persona: 'officer', go: '/console', full: true },
    { dir: 'console', name: 'queue', persona: 'officer', go: '/console/queue', full: true },
    { dir: 'console', name: 'matches', persona: 'officer', go: '/console/matches', full: true },
    { dir: 'console', name: 'match-review', persona: 'officer', go: async (page) => page.goto(await firstHref(page, '/console/matches', '/console/matches/')).then(() => undefined), full: true },
    { dir: 'console', name: 'parties', persona: 'officer', go: '/console/parties', full: true },
    { dir: 'console', name: 'party', persona: 'officer', go: async (page) => page.goto(await firstHref(page, '/console/parties', '/console/parties/')).then(() => undefined), full: true },
    { dir: 'console', name: 'party-company', persona: 'officer', go: `/console/parties/${company}`, full: true },
    { dir: 'console', name: 'decisions', persona: 'officer', go: '/console/decisions', full: true },
    { dir: 'console', name: 'reports', persona: 'officer', go: '/console/reports', full: true },
    { dir: 'console', name: 'report', persona: 'officer', go: async (page) => page.goto(await firstHref(page, '/console/reports', '/console/reports/')).then(() => undefined), full: true },
    { dir: 'console', name: 'monitoring', persona: 'officer', go: '/console/monitoring', full: true },
    /* Buyer files and the developer portal (M5). */
    { dir: 'files', name: 'console-parties-id-buyer-file', persona: 'officer', go: async (page) => {
      const party = storeRows<{ id: string; subjectId: string }>('files').find((row) => row.id === shared.fileId)?.subjectId ?? ''
      await page.goto(`/console/parties/${party}`)
      await streamed(page)
    }, crop: '[data-testid="buyer-file-panel"]' },
    { dir: 'files', name: 'developer', persona: 'developer-owner', go: '/developer', full: true },
    { dir: 'files', name: 'developer-brokers', persona: 'developer-owner', go: '/developer/brokers', full: true },
    { dir: 'files', name: 'developer-projects', persona: 'developer-owner', go: '/developer/projects', full: true },
    { dir: 'files', name: 'developer-settings', persona: 'developer-owner', go: '/developer/settings', full: true },
    { dir: 'files', name: 'developer-search-empty', persona: 'developer-owner', go: '/developer?q=Demo%20nobody%20by%20this%20name', full: true },
    { dir: 'files', name: 'developer-files-id', persona: 'developer-owner', go: `/developer/files/${encodeURIComponent(shared.fileId)}`, full: true },
    { dir: 'files', name: 'developer-verify', persona: 'developer-owner', go: '/developer/verify', full: true },
    { dir: 'files', name: 'developer-verify-verified', persona: 'developer-owner', go: '/developer/verify', full: true, act: (page) => verifyPdf(page, shared.pdf, 'verified') },
    { dir: 'files', name: 'developer-verify-refused', persona: 'developer-owner', go: '/developer/verify', full: true, act: (page) => verifyPdf(page, changed, 'changed') },
    { dir: 'files', name: 'f-file-number', persona: 'developer-owner', go: async (page) => page.goto(`/f/${await fileNumber(page)}`).then(() => undefined), full: true },
    { dir: 'files', name: 'f-unknown', persona: null, go: '/f/IL-0000-0000-0000', full: true },
    /* The style guide (M1). */
    { dir: 'm1', name: 'design-en', persona: null, go: '/design', full: true },
    /* The app shell specimen (#shell): its rail collapsed at 1440, as the section; its phone rail sheet open at 390, as the window. */
    { dir: 'm1', name: 'design-en-shell', persona: null, go: '/design', only: { width: 1440, file: 'design-en-1440-shell-collapsed.png' }, crop: '#shell', act: async (page) => {
      await page.locator('#shell').getByRole('button', { name: /collapse/i }).first().click()
    } },
    { dir: 'm1', name: 'design-en-sheet', persona: null, go: '/design', only: { width: 390, file: 'design-en-390-rail-sheet.png' }, act: async (page) => {
      await page.locator('#shell').scrollIntoViewIfNeeded()
      await page.locator('#shell').getByRole('button', { name: /menu/i }).first().click()
      await expect(page.getByRole('dialog').filter({ visible: true }).first()).toBeVisible()
    } },
    /* Marketing site: sector pages, security, inspection, coming next and the Sectors menu (site-sectors). */
    ...['auditors-and-accountants', 'corporate-service-providers', 'precious-metals-and-stones', 'security', 'inspection', 'coming-next'].map((route) => ({ ...site(route, `/${route}`), dir: 'site-sectors' })),
    /* Site pass: the close of each sector page, its "Read the guide:" link with the talk section around it (the page shots above are the first window only). */
    ...['auditors-and-accountants', 'corporate-service-providers', 'precious-metals-and-stones'].map((route) => ({ ...site(`${route}-guide-link`, `/${route}`, { full: false, crop: '#talk' }), dir: 'site-sectors' })),
    { ...site('nav-sectors', '/'), dir: 'site-sectors', full: false, act: async (page: Page, width: number) => {
      await page.evaluate(() => window.scrollTo(0, 0))
      if (width === 390) await page.locator('.ed-menu-button').click()
      else await page.locator('button[aria-controls="ed-sectors"]').click()
    } },
    /* Marketing site, every address (site-v2). */
    ...['about', 'coming-next', 'contact', 'guides', 'how-it-works', 'inspection', 'pricing', 'privacy', 'real-estate', 'security', 'terms'].map((route) => site(route, `/${route}`)),
    site('home', '/'),
    site('not-found', '/no-such-page'),
    ...guides.map((slug) => site(`guides-${slug}`, `/guides/${slug}`)),
    ...drawings.map((slug) => site(`guides-${slug}-drawing`, `/guides/${slug}`, { full: false, crop: '.ed-g-figure' })),
    site('real-estate-guide-links', '/real-estate', { full: false, crop: '#screening' }),
    /* Claims pass: the drawings whose words now say they are a demo, which the first window of a page too tall for 1.5 MB leaves out. */
    site('home-film', '/', { full: false, crop: '.ed-film-wrap', act: noStickyNav }),
    site('home-owners', '/', { full: false, crop: '#owners', act: noStickyNav }),
    site('real-estate-buyer', '/real-estate', { full: false, crop: '#buyer', act: noStickyNav }),
    /* Review of the claims pass: the home record ledger, the developer's buyer file and the inspection slips print the demo record's identity and screening rows, and now say they are a demo. */
    site('home-record', '/', { full: false, crop: '#record', act: noStickyNav }),
    site('home-readers', '/', { full: false, crop: '#readers', act: noStickyNav }),
    site('inspection-record', '/inspection', { full: false, crop: '.ed-in-record', act: noStickyNav }),
    ...[['precious-metals-and-stones', 'parties'], ['precious-metals-and-stones', 'gold'], ['corporate-service-providers', 'nominees'], ['corporate-service-providers', 'trusts']].map(([route, chapter]) => ({ ...site(`${route ?? ''}-${chapter ?? ''}`, `/${route ?? ''}`, { full: false, crop: `#${chapter ?? ''}`, act: noStickyNav }), dir: 'site-sectors' })),
    ...['contact', 'guides-source-of-funds', 'privacy', 'real-estate'].map((name) => ({ ...firstScreen('site-v2/seo', name, `/${name.replace(/^guides-/, 'guides/')}`) })),
  ]
}

/**
 * The social cards (/og/<path>), saved as drawn: they are images, not pages.
 * Which cards exist is read from the pages themselves: every address in the
 * sitemap and every link on the home page (the footer's privacy notice and
 * terms are kept out of the sitemap) is fetched, and each page whose
 * `og:image` is one of our /og cards has that card written. Before the site
 * pass the retake read the files already on record
 * (docs/screens/site-v2/og), so a page added later (seven guides, three
 * sector pages) never had its card written. A card on record that no page
 * names fails the retake. The record is still read from docs/screens, not
 * GALLERY_DIR, so a run into an empty folder checks the same list
 * (integration, 10 December 2026). `src/components/marketing/site/seo.test.ts`
 * holds the other side: every inner page and guide names its card, and the
 * card is on record.
 */
async function servedCards(page: Page): Promise<Map<string, string>> {
  const sitemap = await (await page.request.get('/sitemap.xml')).text()
  const home = await (await page.request.get('/')).text()
  const paths = new Set<string>([
    ...[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1] ?? '/').pathname),
    ...[...home.matchAll(/href="(\/[a-z0-9/-]*)"/g)].map((match) => match[1] ?? '/'),
  ])
  const found = new Map<string, string>()
  for (const address of paths) {
    const response = await page.request.get(address, { maxRedirects: 0 })
    if (response.status() !== 200 || !(response.headers()['content-type'] ?? '').startsWith('text/html')) continue
    const image = /<meta property="og:image" content="([^"]+)"/.exec(await response.text())?.[1]
    if (image === undefined) continue
    const card = new URL(image.replace(/&amp;/g, '&'), 'https://identlayer.com').pathname
    if (card.startsWith('/og/')) found.set(address, card)
  }
  return found
}

async function retakeCards(page: Page): Promise<void> {
  const record = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'site-v2', 'og')
  const dir = path.join(ROOT, 'site-v2', 'og')
  fs.mkdirSync(dir, { recursive: true })
  const served = await servedCards(page)
  /* Thirteen guides and the inner pages, the three sector pages among them. */
  for (const address of ['/precious-metals-and-stones', '/corporate-service-providers', '/auditors-and-accountants', '/guides/tipping-off', '/privacy']) expect(served.get(address), address).toBe(`/og${address}`)
  const names = new Map([...served.values()].map((card) => [`og-${card.slice('/og/'.length).replace(/\//g, '-')}.png`, card]))
  const stale = fs.readdirSync(record).filter((name) => name.startsWith('og-') && name.endsWith('.png') && !names.has(name))
  expect(stale, 'cards on record that no page names').toEqual([])
  for (const [file, card] of names) {
    const response = await page.request.get(card)
    expect(response.status(), card).toBe(200)
    expect(response.headers()['content-type'], card).toBe('image/png')
    fs.writeFileSync(path.join(dir, file), await response.body())
  }
}

/**
 * The platform admin's own live emergency access grant at Demo Realty: opened
 * with a written reason on the first visit, followed from the list after that
 * (one live grant per person and organisation).
 */
async function openGrant(page: Page): Promise<void> {
  await page.goto('/admin/emergency')
  await streamed(page)
  const open = page.getByTestId('open-emergency-record').first()
  if ((await open.count()) > 0) {
    await page.goto((await open.getAttribute('href')) ?? '/admin/emergency')
    await streamed(page)
    return
  }
  const form = page.getByTestId('emergency-access-form')
  await form.getByRole('combobox').click()
  await page.getByRole('option', { name: 'Demo Realty', exact: true }).click()
  await form.getByRole('radio', { name: 'One hour' }).check()
  await form.getByLabel('Reason').fill('Demo Realty owner asked us to check why a record page fails')
  await form.getByRole('button', { name: 'Open emergency access' }).click()
  await page.waitForURL(/\/admin\/emergency\/[^/]+$/)
  /* Load it again, so the toast saying the grant opened is not in the picture. */
  await page.reload()
  await streamed(page)
}

/** A party of the organisation whose source of funds names an uploaded document, read from this run's store. */
function documentParty(orgId: string): string {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'gallery', 'local.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { collections: { sourceOfFunds?: { orgId: string; partyId: string; documentPaths: string[] }[] } }
  const row = (data.collections.sourceOfFunds ?? []).find((entry) => entry.orgId === orgId && /\/[0-9a-f]{64}\.pdf$/.test(entry.documentPaths[0] ?? ''))
  if (row === undefined) throw new Error(`The seed has no uploaded document at ${orgId}`)
  return row.partyId
}

/**
 * The surfaces added after the M7 to M14 gallery: emergency access, raising a
 * report from the record, an officer reading an uploaded document, and the
 * framed 404s. Platform admin first, so the officer's audit page holds the
 * grant and its reads. Sign-up in supabase mode, the second factor and the
 * reset approval on /app/team need the Postgres fixture: SHOTS_DIR on
 * e2e/second-factor.spec.ts writes those.
 */
function recentShots(): Shot[] {
  const seed = seedInfo() as ReturnType<typeof seedInfo> & { parties: Record<string, string> }
  const marinaGate = seed.deals['marinaGate'] ?? ''
  const estates = seed.deals['estates'] ?? ''
  return [
    { dir: 'account', name: 'admin-emergency-grant', persona: 'platform-admin', go: openGrant, sections: ['#reports-title', '#events-title'] },
    { dir: 'account', name: 'admin-emergency', persona: 'platform-admin', go: '/admin/emergency', sections: ['#access-title', '#access-log-title'] },
    { dir: 'not-found', name: 'admin-record', persona: 'platform-admin', go: '/admin/emergency/not-a-grant' },
    { dir: 'console', name: 'audit', persona: 'officer', go: '/console/audit', sections: ['#emergency-access'] },
    { dir: 'console', name: 'decision-raise-report', persona: 'officer', go: `/console/decisions/${marinaGate}`, sections: ['#raise'] },
    { dir: 'console', name: 'party-documents', persona: 'officer', go: `/console/parties/${documentParty('org-demo-realty')}`, sections: ['#funds', '#raise'] },
    { dir: 'not-found', name: 'console', persona: 'officer', go: '/console/no-such-page' },
    { dir: 'desk', name: 'desk-console-decision-raise-report', persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', `/desk/console/decisions/${estates}`), sections: ['#raise'] },
    { dir: 'desk', name: 'desk-console-party-documents', persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', `/desk/console/parties/${documentParty('org-demo-estates')}`), sections: ['#funds', '#raise'] },
    { dir: 'not-found', name: 'desk', persona: 'managed-officer', go: '/desk/no-such-page' },
    { dir: 'not-found', name: 'workspace', persona: 'agent', go: '/app/no-such-page' },
    { dir: 'not-found', name: 'site-signed-in', persona: 'agent', go: '/no-such-page' },
    { dir: 'not-found', name: 'address-not-readable-signed-in', persona: 'agent', go: '/app/%E0%A4%A' },
    { dir: 'not-found', name: 'site', persona: null, go: '/no-such-page' },
    { dir: 'not-found', name: 'address-not-readable', persona: null, go: '/%E0%A4%A' },
  ]
}

function shots(): Shot[] {
  if (PHASE === 'recent') return recentShots()
  if (PHASE === 'retake') return retakeShots()
  const seed = seedInfo() as ReturnType<typeof seedInfo> & {
    dealer: Record<string, string>
    engagements: Record<'csp' | 'auditors', { engagementId: string }>
  }
  const list: Shot[] = [
    /* Inspection pack (M7). */
    { dir: 'inspection', name: `inspection-${PHASE}`, persona: 'officer', go: '/console/inspection', sections: ['Exported packs', 'What a pack holds'] },
    /* Business risk assessment, policies and training (M8). */
    { dir: 'programme', name: `risk-${PHASE}`, persona: 'officer', go: '/console/risk', sections: ['Builder'] },
    { dir: 'programme', name: `policies-${PHASE}`, persona: 'officer', go: '/console/policies', sections: ['policy-register'] },
    { dir: 'programme', name: `training-${PHASE}`, persona: 'officer', go: '/console/training', sections: [PHASE === 'filled' ? 'training-courses' : 'Courses', 'training-team'] },
    /* API settings (M14). */
    { dir: 'api', name: 'app-settings-api', persona: 'owner', go: '/app/settings/api', sections: ['Webhooks', 'Recent API calls'] },
    { dir: 'api', name: 'app-settings-api-read-only', persona: 'agent', go: '/app/settings/api' },
    { dir: 'api', name: 'app-settings-api-reference', persona: 'owner', go: '/app/settings/api/reference', sections: ['operation'] },
    /* Reused identities (M10). */
    { dir: 'reuse', name: 'console-reused', persona: 'officer', go: '/console/reused' },
    /* The desk (M9). */
    { dir: 'desk', name: 'desk', persona: 'managed-officer', go: '/desk', sections: ['clients'] },
    { dir: 'desk', name: 'desk-queue', persona: 'managed-officer', go: '/desk/queue' },
    { dir: 'desk', name: 'desk-client', persona: 'managed-officer', go: async (page) => page.goto(await firstHref(page, '/desk', '/desk/clients/')).then(() => undefined), sections: ['Hand-off notes'] },
    { dir: 'desk', name: 'desk-console', persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', '/desk/console') },
    { dir: 'desk', name: `desk-console-risk-${PHASE}`, persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', '/desk/console/risk') },
    { dir: 'desk', name: 'desk-console-reused', persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', '/desk/console/reused') },
  ]
  if (PHASE === 'filled') {
    list.push(
      { dir: 'inspection', name: 'inspection-pack', persona: 'officer', go: async (page) => page.goto(await firstHref(page, '/console/inspection', '/console/inspection/')).then(() => undefined), sections: ['inspection-integrity', 'inspection-access'] },
      { dir: 'inspection', name: 'inspection-owner', persona: 'owner', go: '/console/inspection' },
      { dir: 'programme', name: 'risk-versions-2', persona: 'officer', go: '/console/risk/versions/2' },
      { dir: 'programme', name: 'policies-topic', persona: 'officer', go: '/console/policies/training', sections: ['policy-versions'] },
      { dir: 'programme', name: 'training-course', persona: 'officer', go: async (page) => page.goto(await firstHref(page, '/console/training', '/console/training/')).then(() => undefined), sections: ['course-people'] },
    )
  }
  if (PHASE === 'empty') {
    const { saleCash, supplier } = seed.dealer
    const csp = seed.engagements.csp.engagementId
    const auditors = seed.engagements.auditors.engagementId
    list.push(
      /* Dealer workspace (M12). */
      { dir: 'dpms', name: 'dealer', persona: 'dealer-sales', go: '/dealer' },
      { dir: 'dpms', name: 'dealer-sales-new', persona: 'dealer-sales', go: '/dealer/sales/new' },
      { dir: 'dpms', name: 'dealer-sales-id', persona: 'dealer-sales', go: `/dealer/sales/${saleCash ?? ''}` },
      { dir: 'dpms', name: 'dealer-customers', persona: 'dealer-sales', go: '/dealer/customers' },
      { dir: 'dpms', name: 'dealer-officer', persona: 'dealer-officer', go: '/dealer/officer', sections: ['sales-waiting'] },
      { dir: 'dpms', name: 'dealer-officer-sales-id', persona: 'dealer-officer', go: `/dealer/officer/sales/${saleCash ?? ''}`, sections: ['officer-report'] },
      { dir: 'dpms', name: 'dealer-officer-customers', persona: 'dealer-officer', go: '/dealer/officer/customers' },
      { dir: 'dpms', name: 'dealer-officer-suppliers', persona: 'dealer-officer', go: '/dealer/officer/suppliers' },
      { dir: 'dpms', name: 'dealer-officer-suppliers-id', persona: 'dealer-officer', go: `/dealer/officer/suppliers/${supplier ?? ''}`, sections: ['supplier-documents', 'supplier-requirements'] },
      /* Engagement workspaces for corporate service providers and auditors (M13). */
      { dir: 'csp-auditors', name: 'provider-csp', persona: 'csp-staff', go: '/provider' },
      { dir: 'csp-auditors', name: 'provider-engagements-new-csp', persona: 'csp-staff', go: '/provider/engagements/new' },
      { dir: 'csp-auditors', name: 'provider-engagements-id-csp', persona: 'csp-staff', go: `/provider/engagements/${csp}`, sections: ['owners'] },
      { dir: 'csp-auditors', name: 'provider-officer-csp', persona: 'csp-officer', go: '/provider/officer' },
      { dir: 'csp-auditors', name: 'provider-officer-id-csp', persona: 'csp-officer', go: `/provider/officer/${csp}`, sections: ['risk', 'reporting'] },
      { dir: 'csp-auditors', name: 'provider-auditors', persona: 'auditors-staff', go: '/provider' },
      { dir: 'csp-auditors', name: 'provider-engagements-id-auditors', persona: 'auditors-staff', go: `/provider/engagements/${auditors}` },
      { dir: 'csp-auditors', name: 'provider-officer-auditors', persona: 'auditors-officer', go: '/provider/officer' },
      { dir: 'csp-auditors', name: 'provider-officer-id-auditors', persona: 'auditors-officer', go: `/provider/officer/${auditors}`, sections: ['risk', 'reporting'] },
      { dir: 'csp-auditors', name: 'provider-closed', persona: 'agent', go: '/provider' },
    )
  }
  return list
}

for (const width of WIDTHS) {
  test(`${PHASE} surfaces at ${String(width)}`, async ({ browser }) => {
    test.setTimeout(600_000)
    const byPersona = new Map<PersonaId | null, Shot[]>()
    /* GALLERY_NAMES (comma separated) takes only those shots of the phase, to retake one or two. */
    const names = (process.env['GALLERY_NAMES'] ?? '').split(',').map((name) => name.trim()).filter((name) => name !== '')
    for (const shot of shots().filter((entry) => names.length === 0 || names.includes(entry.name))) byPersona.set(shot.persona, [...(byPersona.get(shot.persona) ?? []), shot])
    /* Site pass: GALLERY_NAMES=og-cards takes the social cards alone (with other names, beside them). */
    const takeCards = PHASE === 'retake' && (names.length === 0 || names.includes('og-cards'))
    if (takeCards && !byPersona.has(null)) byPersona.set(null, [])
    for (const [persona, list] of byPersona) {
      const page = await signIn(browser, persona, width)
      for (const shot of list) await take(page, shot, width)
      if (takeCards && persona === null && width === 1440) await retakeCards(page)
      await page.context().close()
    }
  })
}
