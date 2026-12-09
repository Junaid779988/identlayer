/**
 * All copy, one file per surface. English only (owner decision, 9 December
 * 2026): there is no second language and no language switch.
 *
 * Message rules, checked by messages.test.ts:
 *  - sentence case, plain words, no em dashes
 *  - numbers are formatted in code (./format.ts) and passed in as `{n}`; a
 *    message never uses `#` or `{x, number}` so digits always come out the same
 *  - plurals use `{count, plural, ...}` with the preformatted `{n}` inside
 */
import admin from '../messages/en/admin.json'
import auth from '../messages/en/auth.json'
import billing from '../messages/en/billing.json'
import buyer from '../messages/en/buyer.json'
import common from '../messages/en/common.json'
import consoleMessages from '../messages/en/console.json'
import desk from '../messages/en/desk.json'
import developer from '../messages/en/developer.json'
import files from '../messages/en/files.json'
import link from '../messages/en/link.json'
import marketing from '../messages/en/marketing.json'
import onboarding from '../messages/en/onboarding.json'
import system from '../messages/en/system.json'
import workspace from '../messages/en/workspace.json'

export const MESSAGE_SURFACES = ['marketing', 'buyer', 'link', 'workspace', 'console', 'developer', 'files', 'desk', 'admin', 'billing', 'auth', 'onboarding', 'system', 'common'] as const
export type MessageSurface = (typeof MESSAGE_SURFACES)[number]

export const messages = { marketing, buyer, link, workspace, console: consoleMessages, developer, files, desk, admin, billing, auth, onboarding, system, common } satisfies Record<MessageSurface, unknown>
export type Messages = typeof messages

export const LOCALE = 'en'

/**
 * The only messages sent to the browser. Everything else is rendered on the
 * server, so the wording of one surface (the console's report copy, say)
 * never travels to a person on another. A client component that needs words
 * takes them as props from its server parent.
 */
export const clientMessages = { common, system }
