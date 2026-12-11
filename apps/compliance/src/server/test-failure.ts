/**
 * Test only: a failure on demand, so a browser test can reach the error pages
 * (`src/app/error.tsx` and `src/app/global-error.tsx`) of a production build
 * through a real failed request (surfaces pass, 11 December 2026;
 * `e2e/surfaces.spec.ts`). Before, no request could make the root layout
 * fail, and the root error page was only drawn from its body
 * (`e2e/catalogue.spec.ts`).
 *
 * With IDENTLAYER_TEST_ERROR_PAGES=1, and only in local mode, a file named
 * `test-fail-page` in the local data directory makes `/dev/fail` throw, and a
 * file named `test-fail-root` makes the root layout throw on every request
 * that renders it, and one named `test-fail-link` makes an open party link
 * page throw, for the link's own error page (payloads pass,
 * `e2e/link-payload.spec.ts`). Two more reach the error pages of the public
 * routes (claims pass): `test-fail-site` makes the marketing catch-all
 * (an unknown address on the site) throw, for `(marketing)/error.tsx`, and
 * `test-fail-file` makes the public file check `/f/[fileNumber]` throw, for
 * its own `error.tsx` (`e2e/public-errors.spec.ts`). `test-fail-site-layout` makes the
 * marketing layout itself throw on every site request while armed (the site's
 * pages are rendered on demand: the root layout reads the locale), which `(marketing)/error.tsx`
 * cannot catch, for the root `app/error.tsx` (claims gate pass). `test-fail-onboarding` makes a setup step
 * `/onboarding/[step]` throw, for setup's own `error.tsx` (film pass). The test writes and removes the files. With the switch off
 * nothing is read, `/dev/fail` answers 404, and nothing changes. Set the switch on `next start`, never on
 * `next build`: the root layout also runs while the build prerenders static
 * pages, and an armed file there would fail the build.
 *
 * The thrown message carries a demo record id and name on purpose: the test
 * checks that neither, nor any stack line, reaches the screen or the page's
 * markup.
 */
import 'server-only'
import fs from 'node:fs'
import path from 'node:path'
import { dataDir, dataMode } from './env'

export type TestFailure = 'page' | 'root' | 'link' | 'site' | 'site-layout' | 'file' | 'onboarding'

/** The demo record the thrown error names. */
export const TEST_FAILURE_RECORD = 'DEMO-FAIL-0001 Demo Failing Buyer'

export function testFailuresOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return dataMode(env) === 'local' && env['IDENTLAYER_TEST_ERROR_PAGES'] === '1'
}

export function testFailureArmed(kind: TestFailure, env: NodeJS.ProcessEnv = process.env): boolean {
  return testFailuresOn(env) && fs.existsSync(path.join(dataDir(env), `test-fail-${kind}`))
}

/** Throws when the failure is armed: an error whose message and stack name the demo record. */
export function failIfArmed(kind: TestFailure, env: NodeJS.ProcessEnv = process.env): void {
  if (testFailureArmed(kind, env)) throw new Error(`Test failure (${kind}) while reading ${TEST_FAILURE_RECORD}`)
}
