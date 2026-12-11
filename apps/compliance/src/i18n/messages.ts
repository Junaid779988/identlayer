/**
 * All copy, one file per surface. English only (owner decision, 9 December
 * 2026): there is no second language and no language switch.
 *
 * Message rules, checked by messages.test.ts:
 *  - sentence case, plain words, no em dashes
 *  - numbers are formatted in code (./format.ts) and passed in as `{n}`; a
 *    message never uses `#` or `{x, number}` so digits always come out the same
 *  - plurals use `{count, plural, ...}` with the preformatted `{n}` inside
 *
 * `usecases` is not a surface: it holds the words the use cases answer with
 * (form field messages and error fallbacks), read by src/server/usecases/_words.ts.
 */
import admin from '../messages/en/admin.json'
import api from '../messages/en/api.json'
import auth from '../messages/en/auth.json'
import billing from '../messages/en/billing.json'
import common from '../messages/en/common.json'
import consoleMessages from '../messages/en/console.json'
import dealer from '../messages/en/dealer.json'
import email from '../messages/en/email.json'
import desk from '../messages/en/desk.json'
import developer from '../messages/en/developer.json'
import files from '../messages/en/files.json'
import inspection from '../messages/en/inspection.json'
import link from '../messages/en/link.json'
import marketing from '../messages/en/marketing.json'
import onboarding from '../messages/en/onboarding.json'
import programme from '../messages/en/programme.json'
import reuse from '../messages/en/reuse.json'
import csp from '../messages/en/csp.json'
import auditors from '../messages/en/auditors.json'
import system from '../messages/en/system.json'
import usecases from '../messages/en/usecases.json'
import workspace from '../messages/en/workspace.json'

export const MESSAGE_SURFACES = ['marketing', 'link', 'workspace', 'console', 'developer', 'files', 'desk', 'admin', 'billing', 'auth', 'onboarding', 'system', 'common', 'inspection', 'programme', 'api', 'reuse', 'dealer', 'csp', 'auditors', 'email', 'usecases'] as const
export type MessageSurface = (typeof MESSAGE_SURFACES)[number]

export const messages = { marketing, link, workspace, console: consoleMessages, developer, files, desk, admin, billing, auth, onboarding, system, common, inspection, programme, api, reuse, dealer, csp, auditors, email, usecases } satisfies Record<MessageSurface, unknown>
export type Messages = typeof messages

export const LOCALE = 'en'

/**
 * The only messages sent to the browser. Everything else is rendered on the
 * server, so the wording of one surface (the console's report copy, say)
 * never travels to a person on another. A client component that needs words
 * takes them as props from its server parent.
 */
export const clientMessages = { common, system: browserSystem() }

/**
 * The system words without the status page's: /status renders on the server,
 * and sending its rows' words to every browser put "Local demo store" in the
 * page of an app running on the Supabase database. Nor the party link email's.
 */
function browserSystem() {
  /* The party link email's words (`email`) are written on the server only (server/usecases/_links.ts); real estate's "your broker" reached a dealer's customer's browser with them (sector pass). */
  /* Nor the root layout's description (`meta`, read in generateMetadata on the server) or the local outbox page's words (`outbox`, a server page): both name real estate brokers and buyers, and reached every party's browser (sector pass review). */
  const { status: _status, email: _email, meta: _meta, outbox: _outbox, ...rest } = system
  return rest
}
