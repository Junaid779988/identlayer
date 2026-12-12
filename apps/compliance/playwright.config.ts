import { defineConfig, devices } from '@playwright/test'
import path from 'node:path'

/**
 * End-to-end tests run against a production build, in local mode, on a fixed
 * port, with a fresh seed at a fixed clock. Nothing here touches `.data`: the
 * run has its own data directory.
 *
 *   pnpm --filter @identlayer/compliance e2e                 smoke tests
 *   MILESTONE=m2 pnpm --filter @identlayer/compliance screens   screenshots into docs/screens/m2
 */
/* E2E_PORT, E2E_DATA_NAME and E2E_SERVER_COMMAND let one surface's spec run on its own port, data directory and server. */
export const E2E_PORT = Number(process.env['E2E_PORT'] ?? 3217)
export const E2E_DATA_DIR = path.resolve(import.meta.dirname, '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')
/* Ten in the morning in Dubai on 9 December 2026 (06:00 UTC), the same rule as defaultSeedClock in src/server/seed.ts; seed.test.ts holds the two together. */
export const E2E_SEED_CLOCK = '2026-12-09T06:00:00.000Z'
const baseURL = `http://localhost:${E2E_PORT}`

const env = {
  IDENTLAYER_DATA_MODE: 'local',
  IDENTLAYER_DATA_DIR: E2E_DATA_DIR,
  IDENTLAYER_SEED_CLOCK: E2E_SEED_CLOCK,
  IDENTLAYER_BASE_URL: baseURL,
  /* The demo cookie is marked Secure in production builds. This run is plain http on localhost. */
  IDENTLAYER_INSECURE_COOKIES: '1',
  /*
   * Stands in for a host whose proxy sets x-real-ip (address pass,
   * src/server/client-address.ts, question 296), so each spec's made-up
   * address keeps its own per-address count. Not a claim about any host.
   */
  IDENTLAYER_CLIENT_IP_HEADER: 'x-real-ip',
}

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env['CI'],
  retries: 0,
  reporter: [['list']],
  timeout: 30_000,
  use: { baseURL, trace: 'off', video: 'off', screenshot: 'off', locale: 'en-AE', timezoneId: 'Asia/Dubai' },
  projects: [
    { name: 'smoke', testMatch: /(smoke|review)\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the buyer and seller link flow, on its own server. See the top of e2e/link.spec.ts. */
    { name: 'link', testMatch: /link\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the compliance console (M4), on its own server. See the top of e2e/console.spec.ts. */
    { name: 'console', testMatch: /console\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the brokerage workspace (M4), on its own server. See the top of e2e/workspace.spec.ts. */
    { name: 'workspace', testMatch: /workspace\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: buyer files and the developer portal (M5), on its own server. See the top of e2e/files.spec.ts. */
    { name: 'files', testMatch: /files\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: sign-up, onboarding, billing, admin and desk, on its own server. See the top of e2e/account.spec.ts. */
    { name: 'account', testMatch: /account\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: billing state on record and seats on invitations, on its own server. See the top of e2e/billing.spec.ts. */
    { name: 'billing', testMatch: /billing\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: one deal from first link to the developer's access log, across every surface. See the top of e2e/story.spec.ts. */
    { name: 'story', testMatch: /story\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the inspection pack export (M7), on its own server. See the top of e2e/inspection.spec.ts. */
    { name: 'inspection', testMatch: /inspection\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the managed service desk (M9), on its own server. See the top of e2e/desk.spec.ts. */
    { name: 'desk', testMatch: /\/desk\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the compliance programme (M8), on its own server. See the top of e2e/programme.spec.ts. */
    { name: 'programme', testMatch: /programme\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the public API and webhooks (M14), on its own server. See the top of e2e/api.spec.ts. */
    { name: 'api', testMatch: /\/api\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the marketing site, on its own server. See the top of e2e/site.spec.ts. */
    { name: 'site', testMatch: /site\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: reusing a verified identity across brokerages (M10), on two servers. See the top of e2e/reuse.spec.ts. */
    { name: 'reuse', testMatch: /reuse\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: engagement workspaces for corporate service providers and auditors (M13), on its own server. See the top of e2e/csp-auditors.spec.ts. */
    { name: 'csp-auditors', testMatch: /csp-auditors\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the dealer workspace for precious metals and stones (M12), on its own server. See the top of e2e/dealer.spec.ts. */
    { name: 'dealer', testMatch: /dealer\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the supabase data mode with no keys, and the store on a real Postgres. See the top of e2e/store.spec.ts. */
    { name: 'store', testMatch: /store\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: sign-in and the second factor in supabase mode, with the fake sign-in provider and a throwaway Postgres. See the top of e2e/second-factor.spec.ts. */
    { name: 'second-factor', testMatch: /second-factor\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: emergency access for platform staff, on its own server. See the top of e2e/emergency.spec.ts. */
    { name: 'emergency', testMatch: /emergency\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the platform's operator queue, on its own server. See the top of e2e/operator.spec.ts. */
    { name: 'operator', testMatch: /operator\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the touch area of every small button at 390 and 1440, on the operator queue's server. See the top of e2e/targets.spec.ts. */
    { name: 'targets', testMatch: /targets\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the workspace pass (deal views, settings, logo, developer sign-up, managed desks), on its own server. See the top of e2e/workspace-settings.spec.ts. */
    { name: 'workspace-settings', testMatch: /workspace-settings\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: M6 acceptance, sign-up to the first buyer link in under 15 minutes, timed. See the top of e2e/m6.spec.ts. */
    { name: 'm6', testMatch: /\/m6\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: retention and legal holds on a console record (jobs pass), on its own server. See the top of e2e/retention.spec.ts. */
    { name: 'retention', testMatch: /retention\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the identity provider screens (sumsub screens pass), on its own server. See the top of e2e/sumsub-screens.spec.ts. */
    { name: 'sumsub-screens', testMatch: /sumsub-screens\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: dense mode on the console lists, the report copy view and the admin usage chart (console pass), on its own server. See the top of e2e/console-dense.spec.ts. */
    { name: 'console-dense', testMatch: /console-dense\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the console home's views, the officer's deal page and dense mode on every list (console pass to brief 7.1 and 7.2), on its own server. See the top of e2e/console-views.spec.ts. */
    { name: 'console-views', testMatch: /\/console-views\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the developer checks screen (hardening pass), on its own server. See the top of e2e/hardening.spec.ts. */
    { name: 'hardening', testMatch: /hardening\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: names refused for their words say why, in the deal wizard and at sign-up (hardening review), on its own server. See the top of e2e/name-refusals.spec.ts. */
    { name: 'name-refusals', testMatch: /\/name-refusals\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: legal holds through the desk (hardening pass), on the desk demo seed. See the top of e2e/hardening-desk.spec.ts. */
    { name: 'hardening-desk', testMatch: /hardening-desk\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the new deal wizard, the buyer's status page, the developer's file spine and the desk's dense queues (flows pass), on its own server. See the top of e2e/flows.spec.ts. */
    { name: 'flows', testMatch: /\/flows\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: desk parity with the console (desk pass): the client console's views, deals and links through the desk, "New deal" on the console home, the owner's inspection export. See the top of e2e/desk-parity.spec.ts. */
    { name: 'desk-parity', testMatch: /\/desk-parity\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the officer's deal page to brief 7.2 and the console wording to 7.1 and 7.3 (officer pass), on its own server. See the top of e2e/officer-deal.spec.ts. */
    { name: 'officer-deal', testMatch: /\/officer-deal\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: empty states with one button to create (brief 6.7) and the supplier file spine (surfaces pass), on its own server. See the top of e2e/empty-states.spec.ts. */
    { name: 'empty-states', testMatch: /\/empty-states\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the risk meter to brief 6.7 on the console, dealer and provider officer files, each reason linking to its evidence, and its states on /design (risk pass), on its own server. See the top of e2e/risk-meter.spec.ts. */
    { name: 'risk-meter', testMatch: /\/risk-meter\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: a buyer living in a listed country rated with the country reason on the risk meter, at 390 and 1440 (country pass), on its own server with scripts/country-risk-fixtures.ts. See the top of e2e/country-risk.spec.ts. */
    { name: 'country-risk', testMatch: /\/country-risk\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the supplier file's screening matches, each a risk reason's evidence (sumsub pass), on its own server with scripts/supplier-match-fixtures.ts. See the top of e2e/supplier-matches.spec.ts. */
    { name: 'supplier-matches', testMatch: /\/supplier-matches\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the dealer customer and supplier files' matches, each naming its party and its call and opening the console's match review, and the sales desk refused (matches pass), on its own server with scripts/dealer-match-fixtures.ts. See the top of e2e/dealer-matches.spec.ts. */
    { name: 'dealer-matches', testMatch: /\/dealer-matches\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the dealer officer rail on every console page, the match review's back link to the file it came from and a foreign return path ignored (dealer pass), on its own server with scripts/dealer-match-fixtures.ts. See the top of e2e/dealer-parity.spec.ts. */
    { name: 'dealer-parity', testMatch: /\/dealer-parity\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the console for a provider officer and a dealer officer: the sector's rail, its own pages for the brokerage ones, no brokerage word on a shared page, the sector colour on the match review and the party page's return path (sector pass), on its own server with scripts/dealer-match-fixtures.ts and scripts/sector-console-fixtures.ts. See the top of e2e/sector-officers.spec.ts. */
    { name: 'sector-officers', testMatch: /\/sector-officers\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: trusts on every surface (trusts on every surface pass): the console's group of beneficiaries form, the dealer and provider officer files' roles and group, the engagement page's trust roles, on its own server with scripts/trust-surfaces-fixtures.ts. See the top of e2e/trust-surfaces.spec.ts. */
    { name: 'trust-surfaces', testMatch: /\/trust-surfaces\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: party countries asked on the workspace's Add a party, the new-deal wizard, the dealer's sale and a company's link, and corrected by the officer (countries pass), on its own server with scripts/countries-fixtures.ts. See the top of e2e/countries.spec.ts. */
    { name: 'countries', testMatch: /\/countries\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: a company with no country refused on its link and on the provider's Run checks in local mode, as in production (parity pass), on its own server with scripts/parity-fixtures.ts. See the top of e2e/parity.spec.ts. */
    { name: 'parity', testMatch: /\/parity\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the desk's client console for a dealer and a provider client: every desk console page kept in the sector's words or sent to the client console home, the decision and party pages in the sector's nouns, the desk queue's return path, and a call made against an earlier list version (desk pass), on its own server with scripts/dealer-match-fixtures.ts, scripts/sector-console-fixtures.ts and scripts/desk-sector-fixtures.ts. See the top of e2e/desk-sector.spec.ts. */
    { name: 'desk-sector', testMatch: /\/desk-sector\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: a match call on a list entry that changed since reads "Needs a new call" with the earlier call on the console's match list, party page and review and on the dealer customer and supplier files (calls pass), on its own server with scripts/dealer-match-fixtures.ts and scripts/call-standing-fixtures.ts. See the top of e2e/call-standing.spec.ts. */
    { name: 'call-standing', testMatch: /\/call-standing\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: a named desk officer records a match call for a dealer client once its owner recorded the approval naming them, and the desk's waiting on client view in the sector's words (desk pass), on its own server with scripts/dealer-match-fixtures.ts and scripts/desk-decides-fixtures.ts. See the top of e2e/desk-decides.spec.ts. */
    { name: 'desk-decides', testMatch: /\/desk-decides\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: dense mode on the programme lists, the console home's subtitle and three empty states in a browser (lists pass), on its own server with scripts/lists-empty-fixtures.ts. See the top of e2e/dense-lists.spec.ts. */
    { name: 'dense-lists', testMatch: /\/dense-lists\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: console, desk and site parity (parity pass): the greeting and "Reports ready" on both console homes, the provider staff spine, setup without the Stepper, the wizard drawing and the report chapter's guides, on its own server. See the top of e2e/surface-parity.spec.ts. */
    { name: 'surface-parity', testMatch: /\/surface-parity\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: team invitations, the open checkout and unmatched billing events (team pass), on its own server. See the top of e2e/team.spec.ts. */
    { name: 'team', testMatch: /\/team\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: what an agent reads for a Sumsub FINAL rejection and a RED one with a label the app does not hold (webhook pass), on its own server with scripts/rejection-copy-fixtures.ts. See the top of e2e/rejection-copy.spec.ts. */
    { name: 'rejection-copy', testMatch: /\/rejection-copy\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the inspection history table at 390 on the console and the desk, and accepting an invitation at aal1 with the test-only local second factor (polish pass), on its own server. See the top of e2e/polish.spec.ts. */
    { name: 'polish', testMatch: /\/polish\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: brief section 1, an overseas buyer finishes on a phone in under 10 minutes, modelled over slow 4G. See the top of e2e/buyer-time.spec.ts. */
    { name: 'buyer-time', testMatch: /\/buyer-time\.spec\.ts$/, use: { ...devices['iPhone 13'], browserName: 'chromium' } },
    /* Not part of `e2e`: brief 6.5 spacing on the console home and /status, and no browser clear button on any search field at 390 (spacing pass), on its own server. See the top of e2e/spacing.spec.ts. */
    { name: 'spacing', testMatch: /\/spacing\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: brief 6.5 spacing on admin, sign-in and the marketing home, brief 6.6 selected cards on the console queue, the match list and the desk queue, and the error pages reached by a failed request (surfaces pass), on its own server with IDENTLAYER_TEST_ERROR_PAGES=1. See the top of e2e/surfaces.spec.ts. */
    { name: 'surfaces', testMatch: /\/surfaces\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the error pages of the marketing site and the public file check, reached by a failed request (claims pass), on its own server with IDENTLAYER_TEST_ERROR_PAGES=1. See the top of e2e/public-errors.spec.ts. */
    { name: 'public-errors', testMatch: /public-errors\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: rate limits on the walkthrough forms and the invitation page and actions, the selected card marked by its opening control only, and the note on links while no officer is named (doors pass), on its own server with IDENTLAYER_TEST_DOOR_LIMIT=3. See the top of e2e/doors.spec.ts. */
    { name: 'doors', testMatch: /\/doors\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: one party link flooded past its own per-token limit while another link of the same organisation still opens (site pass), on its own server with scripts/link-e2e-fixtures.ts and IDENTLAYER_TEST_LINK_LIMIT=3. See the top of e2e/link-limits.spec.ts. */
    { name: 'link-limits', testMatch: /\/link-limits\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: brief 6.5 measured on the drawn page (bounding boxes) at 390 and 1440: sign-up, the invitation page, every onboarding step, the buyer link and every marketing page (screens pass), on its own server with scripts/link-e2e-fixtures.ts. See the top of e2e/measured-spacing.spec.ts. */
    { name: 'measured-spacing', testMatch: /\/measured-spacing\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the link panel's real expiry under a lifetime other than the default (address pass), on its own server. See the top of e2e/address.spec.ts. */
    { name: 'address', testMatch: /\/address\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: brief 6.8 motion (the decision's pill and spine entry, the buyer's completion check) with and without reduced motion, and a keyboard-only path through the console with brief 6.11 focus rings at 1440 and 390 (motion pass), on its own server with scripts/motion-fixtures.ts. See the top of e2e/motion.spec.ts. */
    { name: 'motion', testMatch: /\/motion\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the /design catalogue (logo and the states brief 6 and 7 name), on its own server. See the top of e2e/catalogue.spec.ts. */
    /* Not part of `e2e`: the link flow in the sector of the organisation that sent it (a dealer's customer at 390 and 1440, a corporate services and an accounting client), the desk's client cards in each client's sector colour, (sector pass), on its own server with scripts/sector-link-fixtures.ts. See the top of e2e/sector-words.spec.ts. */
    { name: 'sector-words', testMatch: /\/sector-words\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: brief 6.6, no card nested more than one level deep, on the DOM of key screens of every surface (sector pass), on the same server as sector-words. See the top of e2e/card-nesting.spec.ts. */
    { name: 'card-nesting', testMatch: /\/card-nesting\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: what a party link page of another sector sends to the browser, its payload and its script chunks (payloads pass), on the same server as sector-words. See the top of e2e/link-payload.spec.ts. */
    { name: 'link-payload', testMatch: /\/link-payload\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: brief section 1's time measure for a dealer's customer, a corporate services client and an accounting client, modelled over slow 4G like buyer-time (payloads pass), and each sector's company, owner and trust (sector link timing). See the top of e2e/sector-time.spec.ts. */
    { name: 'sector-time', testMatch: /\/sector-time\.spec\.ts$/, use: { ...devices['iPhone 13'], browserName: 'chromium' } },
    { name: 'catalogue', testMatch: /\/catalogue\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: a match call sent from a review drawn before its list entry changed is refused and nothing is written (checks pass), with scripts/restartable-server.mjs and scripts/stale-call-fixtures.ts. See the top of e2e/stale-call.spec.ts. */
    { name: 'stale-call', testMatch: /\/stale-call\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: the keyboard walk with the whole focus ring checked, on the dealer officer files, the provider officer file and the managed desk, at 390 and 1440 (checks pass), with scripts/dealer-match-fixtures.ts and scripts/sector-console-fixtures.ts on the desk demo seed. See the top of e2e/keyboard-sectors.spec.ts. */
    { name: 'keyboard-sectors', testMatch: /\/keyboard-sectors\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: run with `screens`. Takes the milestone screenshots. */
    { name: 'screens', testMatch: /\/screens\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    /* Not part of `e2e`: screenshots of the M7 to M14 surfaces at 390 and 1440, scale 2. See the top of e2e/gallery.spec.ts. */
    { name: 'gallery', testMatch: /gallery\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: process.env['E2E_SERVER_COMMAND'] ?? `node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next build && node_modules/.bin/next start -p ${E2E_PORT}`,
    url: `${baseURL}/status`,
    reuseExistingServer: false,
    timeout: 300_000,
    env,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
