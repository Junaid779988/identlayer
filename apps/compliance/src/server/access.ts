/**
 * Who may open which surface, and when multi-factor sign-in is required.
 * Pure functions: no cookies, no store, no Next. session.ts applies them.
 */
import { mfaSatisfied, roleRequiresMfa, type OrgType, type Role, type SectorPackId } from '@identlayer/core'
import { workspaceOpenFor } from '../config/availability'
import { consoleSectorFor, type ConsoleSectorKind } from '../config/console-sector'

export const SURFACES = ['workspace', 'console', 'developer', 'desk', 'admin', 'billing'] as const
export type SurfaceId = (typeof SURFACES)[number]

export interface SessionUser {
  userId: string
  orgId: string
  role: Role
  orgType: OrgType
  displayName: string
  orgName: string
  /**
   * Authenticator assurance level of the session: `aal2` once a second factor
   * was used. In `supabase` mode it is the `aal` claim of the session token.
   */
  aal: 'aal1' | 'aal2'
  /**
   * The organisation's sector pack (its first `sectorPackIds` entry), when the
   * session knows it. It decides the home of a sector workspace (homePathFor).
   */
  sectorPackId?: string | null
}

/** Roles per organisation type that may open each surface (brief, sections 4 and 5). */
const RULES: Record<SurfaceId, Partial<Record<OrgType, readonly Role[]>>> = {
  /* Everyone in a brokerage works from the workspace. What they see there differs by role. */
  workspace: { brokerage: ['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer'] },
  /* Reports live in the console, so it is closed to agents, viewers and admins. An owner may read but not decide. */
  console: { brokerage: ['officer', 'deputy_officer', 'owner'] },
  developer: { developer: ['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer'] },
  desk: { managed_service: ['owner', 'admin', 'officer', 'deputy_officer'] },
  admin: { platform: ['owner', 'admin'] },
  billing: { brokerage: ['owner'] },
}

export function surfaceAllows(surface: SurfaceId, user: Pick<SessionUser, 'role' | 'orgType'>): boolean {
  return RULES[surface][user.orgType]?.includes(user.role) ?? false
}

/**
 * Who must use a second factor, and whether a session has: core's
 * `roleRequiresMfa` and `mfaSatisfied` (packages/core/src/platform/second-factor.ts,
 * brief section 5), re-exported here so the app's callers keep one import.
 */
export { mfaSatisfied, roleRequiresMfa }

export type Gate =
  | { ok: true; user: SessionUser }
  /** `signed_out`: send to sign-in. `wrong_role`: show the calm "This area is for ..." page. `mfa_required`: ask for the second factor. */
  | { ok: false; reason: 'signed_out' }
  | { ok: false; reason: 'wrong_role' | 'mfa_required'; user: SessionUser }

/** The whole gate for one surface. Order matters: role first, so a person in the wrong place is never asked for a code. */
export function gateFor(surface: SurfaceId, user: SessionUser | null): Gate {
  if (user === null) return { ok: false, reason: 'signed_out' }
  if (!surfaceAllows(surface, user)) return { ok: false, reason: 'wrong_role', user }
  if (!mfaSatisfied(user)) return { ok: false, reason: 'mfa_required', user }
  return { ok: true, user }
}

/**
 * The sector workspaces built after M6, each inside the workspace and console
 * surfaces: staff work at `staff`, the officer, deputy and owner at `officer`
 * (an owner reads there and cannot decide, as on the console).
 */
const SECTOR_HOMES: Partial<Record<SectorPackId, { staff: string; officer: string }>> = {
  'ae.dpms': { staff: '/dealer', officer: '/dealer/officer' },
  'ae.csp': { staff: '/provider', officer: '/provider/officer' },
  'ae.auditors': { staff: '/provider', officer: '/provider/officer' },
}

/**
 * Where a person lands after sign-in, and where "go home" leads: the page
 * their work happens on. A brokerage-type organisation in a sector with its
 * own workspace goes there, when that workspace is open to it; otherwise to
 * the brokerage surfaces. Every result is a built page (access.test.ts).
 */
export function homePathFor(user: Pick<SessionUser, 'role' | 'orgType'> & { orgId?: string; sectorPackId?: string | null }): string {
  if (user.orgType === 'developer') return '/developer'
  if (user.orgType === 'managed_service') return '/desk'
  if (user.orgType === 'platform') return '/admin'
  const decides = user.role === 'officer' || user.role === 'deputy_officer'
  const sector = user.sectorPackId ?? null
  const sectorHome = sector === null ? undefined : SECTOR_HOMES[sector as SectorPackId]
  if (sectorHome !== undefined && user.orgId !== undefined && workspaceOpenFor(sector as SectorPackId, user.orgId)) {
    return decides ? sectorHome.officer : sectorHome.staff
  }
  return decides ? '/console' : '/app'
}

/**
 * Which console this person gets, by their organisation's sector pack
 * (config/console-sector.ts consoleSectorFor): the dealer officer's when the
 * dealer workspace is open to it, the provider officer's for ae.csp and
 * ae.auditors when theirs is, the brokerage console otherwise. Null when the
 * session does not know the organisation's sector, so the caller asks the
 * store. Read from the session, so a refusal on the page (an emergency
 * switch, a record not found) never turns a sector's rail into the
 * brokerage one (dealer pass; sector pass).
 */
export function consoleRailKindFor(user: Pick<SessionUser, 'orgId'> & { sectorPackId?: string | null }): ConsoleSectorKind | null {
  if (user.sectorPackId === undefined) return null
  return consoleSectorFor(user.sectorPackId, user.orgId).kind
}

/** Where the second factor is asked for: sign-in sends a person there when their role needs it and this session has not passed it. */
export const SECOND_FACTOR_PATH = '/auth/second-factor'

/** Where a person goes right after signing in: the second factor first when their role needs it, otherwise home. */
export function pathAfterSignIn(user: (Pick<SessionUser, 'role' | 'orgType' | 'aal'> & { orgId?: string; sectorPackId?: string | null }) | null): string {
  if (user === null) return '/sign-in?link=no_membership'
  return mfaSatisfied(user) ? homePathFor(user) : SECOND_FACTOR_PATH
}

/**
 * Parse the `aal` claim of a session token. Anything but `aal2` counts as a
 * single factor, so a missing or odd claim never unlocks a privileged role.
 */
export function aalFromClaim(claim: unknown): 'aal1' | 'aal2' {
  return claim === 'aal2' ? 'aal2' : 'aal1'
}
