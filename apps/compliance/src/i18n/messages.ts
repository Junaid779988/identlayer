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
 *
 * `fallback` holds the root error page's words (src/app/global-error.tsx),
 * which imports its JSON file straight into the browser bundle. The bundler
 * keeps the whole of a JSON file it imports (a named import changed nothing in
 * the built chunk, payloads pass), so these words have a file of their own
 * rather than a key in `system`.
 *
 * `refusals` holds the words a refused name is answered with, read by
 * src/config/name-refusals.ts, which client forms import: a file of its own for
 * the same reason, so those forms' chunks do not carry the whole of `common`
 * (payloads pass review; src/test/client-message-json.test.ts).
 */
import admin from '../messages/en/admin.json'
import api from '../messages/en/api.json'
import auth from '../messages/en/auth.json'
import billing from '../messages/en/billing.json'
import common from '../messages/en/common.json'
import consoleMessages from '../messages/en/console.json'
import dealer from '../messages/en/dealer.json'
import email from '../messages/en/email.json'
import fallback from '../messages/en/fallback.json'
import desk from '../messages/en/desk.json'
import developer from '../messages/en/developer.json'
import files from '../messages/en/files.json'
import inspection from '../messages/en/inspection.json'
import link from '../messages/en/link.json'
import marketing from '../messages/en/marketing.json'
import onboarding from '../messages/en/onboarding.json'
import programme from '../messages/en/programme.json'
import refusals from '../messages/en/refusals.json'
import reuse from '../messages/en/reuse.json'
import csp from '../messages/en/csp.json'
import auditors from '../messages/en/auditors.json'
import system from '../messages/en/system.json'
import usecases from '../messages/en/usecases.json'
import workspace from '../messages/en/workspace.json'

export const MESSAGE_SURFACES = ['marketing', 'link', 'workspace', 'console', 'developer', 'files', 'desk', 'admin', 'billing', 'auth', 'onboarding', 'system', 'common', 'inspection', 'programme', 'api', 'reuse', 'dealer', 'csp', 'auditors', 'email', 'fallback', 'refusals', 'usecases'] as const
export type MessageSurface = (typeof MESSAGE_SURFACES)[number]

export const messages = { marketing, link, workspace, console: consoleMessages, developer, files, desk, admin, billing, auth, onboarding, system, common, inspection, programme, api, reuse, dealer, csp, auditors, email, fallback, refusals, usecases } satisfies Record<MessageSurface, unknown>
export type Messages = typeof messages

export const LOCALE = 'en'

/**
 * The only messages sent to the browser. Everything else is rendered on the
 * server, so the wording of one surface (the console's report copy, say)
 * never travels to a person on another. A client component that needs words
 * takes them as props from its server parent.
 *
 * Only the keys a client component reads (payloads pass, 11 December 2026).
 * Every page carries these, the root layout's: the segment error pages'
 * words (`system.error`, read by every segment error.tsx but the link's, setup's,
 * the marketing site's and the public file check's; `system.rootError`, read
 * by the root `app/error.tsx`, which any audience can reach (claims gate
 * pass); `system.publicError`, read by the site's and the file check's,
 * claims pass; and `system.onboardingError`, read by setup's, which only a
 * new firm's owner reaches, film pass). The party
 * link adds its own error page's (`linkClientMessages`, in
 * src/app/l/[token]/layout.tsx). Before, the root sent the whole of
 * `common`, so "This area is for brokerage teams", "Buyer" and the staff
 * shell's words reached a dealer's customer's browser; and the rest of
 * `system`, which once carried the status page's "Local demo store" and the
 * real estate meta description and party link email (sector pass review).
 * messages.test.ts holds these lists to the client components' own keys.
 */
export const clientMessages = { system: { error: system.error, rootError: system.rootError, publicError: system.publicError, onboardingError: system.onboardingError } }

/** The party link's error page's words (src/app/l/[token]/error.tsx), and nothing else of `common`. */
export const linkClientMessages = { common: { linkError: common.linkError } }
