/**
 * Workspace settings a brokerage (or a developer organisation) keeps on its
 * own organisation row: link defaults and notification preferences. Pure.
 *
 * Link lifetime. The brief asks only that links "are single-purpose, expire,
 * and are rate limited" (docs/BUILD_BRIEF.md, section 8, "Buyer or seller").
 * No source in the sector pack or in docs/REGULATORY_MAP.md sets how long a
 * buyer's link may live, so the bounds here are the product's own: the 72
 * hour default and the 14 day ceiling the app has used since M3
 * (PARTY_LINK_DEFAULT_TTL_HOURS and PARTY_LINK_MAX_TTL_HOURS in
 * apps/compliance/src/server/usecases/_links.ts, and the API's `ttlHours`
 * maximum of 336 in apps/compliance/src/server/api/openapi.ts). Whether a
 * rule should bound it is open question 142.
 *
 * Settings are read from a jsonb column anyone with the right role may write
 * through the Data API, so every read goes through resolveWorkspaceSettings,
 * which keeps only known keys with valid values and fills in the defaults.
 */

/** Hours. Our default, not a rule (open question 142). */
export const LINK_LIFETIME_DEFAULT_HOURS = 72
/** Hours. Our ceiling, not a rule (open question 142). */
export const LINK_LIFETIME_MAX_HOURS = 24 * 14
/** Hours. A link shorter than a day gives a buyer no time to find a passport. Our floor, not a rule. */
export const LINK_LIFETIME_MIN_HOURS = 24
/** The lifetimes a brokerage can choose from: one day, two days, three days, one week, two weeks. */
export const LINK_LIFETIME_CHOICES_HOURS = [24, 48, 72, 168, 336] as const
export type LinkLifetimeHours = (typeof LINK_LIFETIME_CHOICES_HOURS)[number]

/**
 * Emails the scheduled jobs send (apps/compliance/src/server/jobs/run.ts):
 * the officer's deadline reminders, the agent's daily update and, for a
 * developer organisation, the note that a buyer file was shared with it.
 * Each can be turned off by the organisation. Nothing here stops an email a
 * person asked for themselves (a link they send, an invitation).
 */
export const NOTIFICATION_KINDS = ['officerReminders', 'agentUpdates', 'developerFileShared'] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]
export type NotificationPreferences = Record<NotificationKind, boolean>

export const DEFAULT_NOTIFICATIONS: NotificationPreferences = { officerReminders: true, agentUpdates: true, developerFileShared: true }

export interface WorkspaceSettings {
  linkLifetimeHours: LinkLifetimeHours
  notifications: NotificationPreferences
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = { linkLifetimeHours: LINK_LIFETIME_DEFAULT_HOURS, notifications: DEFAULT_NOTIFICATIONS }

export function isLinkLifetime(value: unknown): value is LinkLifetimeHours {
  return typeof value === 'number' && (LINK_LIFETIME_CHOICES_HOURS as readonly number[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** What is stored, made safe: unknown keys dropped, bad values replaced by the default. */
export function resolveWorkspaceSettings(raw: unknown): WorkspaceSettings {
  const stored = isRecord(raw) ? raw : {}
  const linkLifetimeHours = isLinkLifetime(stored['linkLifetimeHours']) ? stored['linkLifetimeHours'] : LINK_LIFETIME_DEFAULT_HOURS
  const given = isRecord(stored['notifications']) ? stored['notifications'] : {}
  const notifications = { ...DEFAULT_NOTIFICATIONS }
  for (const kind of NOTIFICATION_KINDS) {
    const value = given[kind]
    if (typeof value === 'boolean') notifications[kind] = value
  }
  return { linkLifetimeHours, notifications }
}

/** True when the organisation has not turned this kind of email off. Missing or unreadable settings mean on. */
export function notificationAllowed(settings: unknown, kind: NotificationKind): boolean {
  return resolveWorkspaceSettings(settings).notifications[kind]
}

/** The lifetime of a new link: the one asked for when given, else the organisation's default. Never past the ceiling. */
export function linkLifetimeFor(settings: unknown, asked: number | undefined): number {
  const hours = asked ?? resolveWorkspaceSettings(settings).linkLifetimeHours
  return Math.min(Math.max(1, Math.floor(hours)), LINK_LIFETIME_MAX_HOURS)
}

/* The deals view, remembered per person ------------------------------------ */

/**
 * Cards or the dense table (brief, section 6.7: "Tables: dense mode only, for
 * officers who prefer it (toggle in the page header)"). Remembered per person
 * in one cookie that maps a person's id to their choice, so two people on one
 * computer keep their own. Only the last VIEW_PREFERENCE_MAX_PEOPLE are kept.
 */
export const DEAL_VIEWS = ['cards', 'table'] as const
export type DealView = (typeof DEAL_VIEWS)[number]
export const VIEW_PREFERENCE_COOKIE = 'il_deals_view'
/**
 * The console's lists (queue, matches, parties, decisions, reports), on the
 * console and the desk's client console: row cards or the dense table. Same
 * format as the deals cookie, read with dealViewFor and written with
 * withDealView, kept apart so an agent's deals choice never sets an officer's
 * console and the other way round.
 */
export const CONSOLE_VIEW_COOKIE = 'il_console_view'
export const VIEW_PREFERENCE_MAX_PEOPLE = 8

const PERSON_ID = /^[A-Za-z0-9_-]{1,80}$/

function parseViews(text: string | undefined | null): Array<[string, DealView]> {
  if (text === undefined || text === null || text === '') return []
  const found: Array<[string, DealView]> = []
  for (const part of text.split('.')) {
    const [person, view] = part.split('~')
    if (person === undefined || view === undefined || !PERSON_ID.test(person)) continue
    if (!(DEAL_VIEWS as readonly string[]).includes(view)) continue
    if (found.some(([id]) => id === person)) continue
    found.push([person, view as DealView])
  }
  return found
}

/** The view this person chose last, or cards when they never chose. */
export function dealViewFor(cookie: string | undefined | null, personId: string): DealView {
  return parseViews(cookie).find(([id]) => id === personId)?.[1] ?? 'cards'
}

/** The cookie's next value with this person's choice first. A person id that could not be stored leaves it as it was. */
export function withDealView(cookie: string | undefined | null, personId: string, view: DealView): string {
  const others = parseViews(cookie).filter(([id]) => id !== personId)
  if (!PERSON_ID.test(personId)) return others.map(([id, value]) => `${id}~${value}`).join('.')
  return [[personId, view] as const, ...others]
    .slice(0, VIEW_PREFERENCE_MAX_PEOPLE)
    .map(([id, value]) => `${id}~${value}`)
    .join('.')
}
