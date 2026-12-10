/**
 * Written by the independent review of the foundation. These go through the
 * running app: the HTML each person is sent, the payload the router fetches
 * (RSC), the public pages, the link page and the webhook route.
 */
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { seedInfo, signInAs, type PersonaId, streamed } from './helpers'

/* This run's own data directory, the one its server was seeded into (E2E_DATA_NAME, as in playwright.config.ts and seedInfo). */
const DATA_DIR = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')

/** Every path a rail can lead to, on every surface, plus a few with another organisation's ids in them. */
function paths(): string[] {
  const { deals } = seedInfo()
  const { parties } = seedInfo() as unknown as { parties: Record<string, string> }
  return [
    /* Added by the integration review: the pages built in M3 to M6 that sit off the rail. */
    '/app/deals/new', `/app/parties/${parties['creekVistaBuyer']}`, `/app/parties/${parties['palmCourtBuyer']}`,
    '/console/queue', `/console/parties/${parties['creekVistaBuyer']}`, `/console/parties/${parties['palmCourtBuyer']}`,
    `/console/decisions/${deals['creekVista']}`, `/console/matches/${parties['palmCourtBuyer']}/DEMO-LIST-0001`,
    '/developer/verify', '/admin/plans', '/admin/usage', '/admin/billing-events', '/admin/packs', '/admin/lists', '/admin/organisations/org-demo-realty',
    '/app', '/app/deals', '/app/parties', '/app/team', '/app/settings', '/app/billing',
    '/console', '/console/matches', '/console/parties', '/console/decisions', '/console/reports', '/console/monitoring',
    '/console/risk', '/console/policies', '/console/training', '/console/inspection', '/console/audit',
    '/developer', '/developer/projects', '/developer/brokers', '/developer/settings',
    '/desk', '/desk/queue', '/admin', '/admin/approvals', '/admin/emergency',
    '/status',
    `/app/deals/${deals['creekVista']}`, `/app/deals/${deals['declined']}`, `/app/deals/${deals['estates']}`,
    `/console/reports/${deals['creekVista']}`, `/developer/files/${deals['creekVista']}`, `/desk/clients/org-demo-realty`,
    /* Added by the integration of M7 to M15: the reuse page, API settings and the desk's client console. */
    '/console/reused', '/app/settings/api', '/app/settings/api/reference', '/desk/console', '/desk/console/reused', '/desk/console/deals/new',
    `/desk/console/decisions/${deals['creekVista']}`,
    /* Added with the desk's shared console screens (M9): the client console's party, monitoring, audit, inspection and programme pages. */
    '/desk/console/parties', `/desk/console/parties/${parties['creekVistaBuyer']}`, '/desk/console/monitoring', '/desk/console/audit',
    '/desk/console/inspection', '/desk/console/risk', '/desk/console/policies', '/desk/console/policies/sanctions', '/desk/console/training',
    /* Added with the desk's decisions, matches and reports lists and "Raise a report" through the desk. */
    '/desk/console/decisions', '/desk/console/matches', '/desk/console/reports', `/desk/console/reports/${deals['creekVista']}`,
    `/desk/console/matches/${parties['palmCourtBuyer']}/DEMO-LIST-0001`, '/desk/clients/org-demo-estates',
    /* Added with emergency access for platform staff: the record page a grant opens (an unknown grant here, a 404 for everyone). */
    '/admin/emergency/not-a-grant',
    /* Added by the hardening pass: the platform's developer checks. */
    '/admin/developers',
  ]
}

/** The routes that read a document a Demo Realty party uploaded, on the console and the desk. Each answers an empty 404 to everyone outside compliance. */
function documentRoutes(): string[] {
  const data = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'local.json'), 'utf8')) as { collections: { sourceOfFunds?: { orgId: string; partyId: string; documentPaths: string[] }[] } }
  const row = (data.collections.sourceOfFunds ?? []).find((item) => item.orgId === 'org-demo-realty' && /\/[0-9a-f]{64}\.pdf$/.test(item.documentPaths[0] ?? ''))
  const sha256 = /([0-9a-f]{64})\.pdf$/.exec(row?.documentPaths[0] ?? '')?.[1]
  expect(sha256, `an uploaded document in ${DATA_DIR}`).toBeDefined()
  return [`/console/parties/${row?.partyId ?? ''}/documents/${sha256 ?? ''}`, `/desk/console/parties/${row?.partyId ?? ''}/documents/${sha256 ?? ''}`]
}

/**
 * The dealer workspace (M12) and the engagement workspaces (M13). Not in
 * paths(): these sit behind the workspace gate, so a Realty agent is let
 * in and shown the calm "not open" page rather than the "This area is for"
 * page, which the gate test below expects.
 */
function sectorPaths(): string[] {
  const seed = seedInfo() as unknown as { dealer: Record<string, string>; engagements: Record<'csp' | 'auditors', { engagementId: string }> }
  return [
    '/dealer', '/dealer/customers', '/dealer/sales/new', `/dealer/sales/${seed.dealer['saleCash']}`, `/dealer/sales/${seed.dealer['saleBelowThreshold']}`,
    '/dealer/officer', '/dealer/officer/customers', '/dealer/officer/suppliers', `/dealer/officer/sales/${seed.dealer['saleCash']}`, `/dealer/officer/suppliers/${seed.dealer['supplier']}`,
    '/provider', '/provider/engagements/new', `/provider/engagements/${seed.engagements.csp.engagementId}`, `/provider/engagements/${seed.engagements.auditors.engagementId}`,
    '/provider/officer', `/provider/officer/${seed.engagements.csp.engagementId}`, `/provider/officer/${seed.engagements.auditors.engagementId}`,
  ]
}

/** Ids of every report in the seeded store. Read from the data file: the app never sends them to these people. */
function reportIds(): string[] {
  const text = fs.readFileSync(path.join(DATA_DIR, 'local.json'), 'utf8')
  const data = JSON.parse(text) as Record<string, unknown>
  const found: string[] = []
  const walk = (value: unknown, key: string): void => {
    if (Array.isArray(value)) {
      if (key === 'reports' || key === 'reportFilings') for (const row of value) if (typeof (row as { id?: unknown }).id === 'string') found.push((row as { id: string }).id)
      value.forEach((item) => walk(item, key))
    } else if (value !== null && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) walk(child, name)
    }
  }
  walk(data, '')
  /* The seed holds reports. With none found, the checks below would pass without checking anything. */
  expect(found.length, `report ids in ${DATA_DIR}`).toBeGreaterThan(0)
  return found
}

const REPORT_TYPES = /\b(REAR|DPMSR|STR|SAR|HRCA?|CNMR|PNMR|AIFT?|RFIT?)\b/
const REPORT_WORDS = /go\s?aml|suspici|report draft|draft to review|ready to file|marked as filed|File without delay|Deadline not confirmed|partial match|possible match/i

async function everythingSentTo(page: Page, route: string): Promise<string> {
  const html = await page.request.get(route, { maxRedirects: 0 })
  const rsc = await page.request.get(route, { maxRedirects: 0, headers: { RSC: '1', 'Next-Router-Prefetch': '1' } })
  const full = await page.request.get(route, { maxRedirects: 0, headers: { RSC: '1' } })
  return `${await html.text()}\n${await rsc.text()}\n${await full.text()}`
}

test.describe('no tipping off, through the running app', () => {
  test('the seed has reports to hide', () => {
    expect(reportIds().length).toBeGreaterThanOrEqual(3)
  })

  /* Sales staff at the dealer and staff at the two engagement firms added by the integration of M7 to M15. */
  for (const persona of ['agent', 'agent-2', 'viewer', 'developer-owner', 'developer-member', 'dealer-sales', 'csp-staff', 'auditors-staff'] as const satisfies readonly PersonaId[]) {
    test(`${persona} is sent no report id, type or wording on any path, in HTML or in the router payload`, async ({ page }) => {
      test.setTimeout(120_000)
      await signInAs(page, persona)
      const ids = reportIds()
      /* Added with reading an uploaded document: both document routes, for a document that exists. They are route handlers, not pages, so they are not in paths(). */
      for (const route of [...paths(), ...sectorPaths(), ...documentRoutes()]) {
        const sent = await everythingSentTo(page, route)
        /* A document route answers an empty 404: no bytes, no page. */
        if (route.includes('/documents/')) expect(sent.trim(), `${persona} ${route} is sent the document`).toBe('')
        expect(sent, `${persona} ${route} names a report type`).not.toMatch(REPORT_TYPES)
        expect(sent, `${persona} ${route} uses report wording`).not.toMatch(REPORT_WORDS)
        for (const id of ids) expect(sent.includes(`"${id}"`) || sent.includes(`/reports/${id}`), `${persona} ${route} holds report id ${id}`).toBe(false)
        /* A page behind a gate that turned this person away sends nothing of its own, not even hidden in the document's data. */
        if (/not-for-you/.test(sent) && !route.startsWith('/app')) expect(sent, `${persona} ${route} carries the page behind the gate`).not.toMatch(/[a-z] is not built yet|planned-page|testid[^a-z]{1,6}(queue|clients|organisations|buyer-files|plans)\b/)
        /* Nothing of another brokerage either. */
        expect(sent, `${persona} ${route} shows Demo Estates data`).not.toMatch(/Demo Bay|Demo Buyer Estates/)
      }
    })
  }

  test('the buyer link page and the public pages hold none of it', async ({ page }) => {
    const { openLink } = seedInfo()
    for (const route of [`/l/${openLink.token}`, '/l/not-a-token', '/status', '/sign-in', '/sign-up', '/invite/not-a-token']) {
      const sent = await everythingSentTo(page, route)
      expect(sent, route).not.toMatch(REPORT_TYPES)
      expect(sent, route).not.toMatch(REPORT_WORDS)
      for (const id of reportIds()) expect(sent.includes(`"${id}"`), `${route} ${id}`).toBe(false)
    }
  })

  test('the emails held in the outbox say nothing about reports or checks results', async () => {
    const outbox = fs.readFileSync(path.join(DATA_DIR, 'outbox.json'), 'utf8')
    expect(outbox).not.toMatch(REPORT_TYPES)
    expect(outbox).not.toMatch(REPORT_WORDS)
    /* Seed emails carry seed times, not the time the seed happened to run. */
    const first = (JSON.parse(outbox) as { sentAt: string }[])[0]
    expect(first?.sentAt.startsWith('2026-11-30')).toBe(true)
  })
})

test.describe('sessions', () => {
  test('a made-up persona cookie signs nobody in, and cannot name a person of another organisation', async ({ page, context, baseURL }) => {
    for (const value of ['estates-owner', 'user-demo-estates-owner', 'user-demo-officer', 'OFFICER', 'officer%00', 'officer.agent']) {
      await context.clearCookies()
      await context.addCookies([{ name: 'il_persona', value, url: baseURL ?? '' }])
      for (const route of ['/console', '/app', '/desk', '/admin']) {
        await page.goto(route)
        await streamed(page)
        await expect(page, `${value} ${route}`).toHaveURL(/\/sign-in$/)
      }
    }
  })

  test('each persona is turned away from every surface that is not theirs, deep links included', async ({ page }) => {
    /* Five personas over every path: it took 25 of the default 30 seconds alone before /admin/developers was added (hardening pass). */
    test.setTimeout(90_000)
    const allowed: Record<string, RegExp> = {
      agent: /^\/app(?!\/billing)/,
      viewer: /^\/app(?!\/billing)/,
      'developer-member': /^\/developer/,
      'managed-officer': /^\/desk/,
      'platform-admin': /^\/admin/,
    }
    for (const [persona, pattern] of Object.entries(allowed)) {
      await signInAs(page, persona as PersonaId)
      for (const route of paths().filter((item) => item !== '/status' && !pattern.test(item))) {
        await page.goto(route)
        await streamed(page)
        await expect(page.getByTestId('not-for-you'), `${persona} ${route}`).toBeVisible()
        /* Billing sits inside the workspace, so a workspace person keeps their own rail there. Everywhere else there is none. */
        if (route !== '/app/billing') await expect(page.getByRole('navigation', { name: 'Main' }), `${persona} ${route}`).toHaveCount(0)
        await expect(page.locator('main'), `${persona} ${route}`).toHaveCount(1)
      }
    }
  })
})

test.describe('party links', () => {
  test('are rate limited on the page itself, per address', async ({ page }) => {
    const headers = { 'x-real-ip': '203.0.113.77' }
    let limited = 0
    for (let i = 0; i < 25; i += 1) {
      const response = await page.request.get(`/l/guess-${i}`, { headers })
      expect(response.status()).toBe(200)
      if ((await response.text()).includes('Too many tries')) limited += 1
    }
    expect(limited).toBe(5)
    /* Another address is not affected, and a real link still opens. */
    await page.goto(`/l/${seedInfo().openLink.token}`)
    await streamed(page)
    await expect(page.getByTestId('link-open')).toBeVisible()
  })

  test('answer a wrong, malformed or oversized token with the same page, and keep the token out of the page', async ({ page }) => {
    const { openLink } = seedInfo()
    for (const token of ['nope', 'x'.repeat(300), `${openLink.token.slice(0, -1)}_`, '%2e%2e%2fadmin']) {
      const response = await page.request.get(`/l/${token}`, { headers: { 'x-real-ip': '203.0.113.78' } })
      const text = (await response.text()).replace(/<script[\s\S]*?<\/script>/g, '')
      expect(text).toContain('This link is not available')
    }
    const open = await page.request.get(`/l/${openLink.token}`)
    expect(open.headers()['referrer-policy'] ?? (await open.text())).toMatch(/no-referrer/)
    expect((await open.text()).includes('demo.buyer') || (await open.text()).includes('@example.test')).toBe(false)
  })
})

test.describe('the webhook route', () => {
  test('refuses a body that is too large before reading it as a webhook', async ({ request }) => {
    const response = await request.post('/api/webhooks/sumsub', { data: 'x'.repeat(1024 * 1024 + 10), headers: { 'content-type': 'application/json' } })
    expect(response.status()).toBe(400)
  })

  test('has no GET and gives nothing away', async ({ request }) => {
    const response = await request.get('/api/webhooks/sumsub')
    expect(response.status()).toBe(405)
  })
})

test.describe('the shell', () => {
  test('keeps search and sign out when the rail is collapsed to 72px, and the rail is 248px when open', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await signInAs(page, 'officer')
    const rail = page.locator('aside')
    expect((await rail.boundingBox())?.width).toBe(248)
    await page.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect.poll(async () => (await rail.boundingBox())?.width).toBe(72)
    await expect(rail.getByRole('button', { name: 'Search' })).toBeVisible()
    await rail.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/sign-in$/)
  })

  test('lays the summary row out as 6 + 3 + 3, not as identical tiles', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    for (const persona of ['officer', 'agent'] as const) {
      await signInAs(page, persona)
      const widths = await page.locator('#main-content .rounded-summary').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().width)))
      expect(widths).toHaveLength(3)
      expect(widths[0]).toBeGreaterThan((widths[1] ?? 0) * 1.8)
      expect(widths[1]).toBe(widths[2])
    }
  })
})
