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
 * GALLERY_DIR changes the root folder (default docs/screens).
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
}

test.describe.configure({ mode: 'serial' })
test.skip(PHASE !== 'empty' && PHASE !== 'filled' && PHASE !== 'recent', 'Set GALLERY=empty, GALLERY=filled or GALLERY=recent to take the screenshots')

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
    for (const shot of shots()) byPersona.set(shot.persona, [...(byPersona.get(shot.persona) ?? []), shot])
    for (const [persona, list] of byPersona) {
      const page = await signIn(browser, persona, width)
      for (const shot of list) await take(page, shot, width)
      await page.context().close()
    }
  })
}
