/**
 * Who may open which surface, and when multi-factor sign-in is required.
 * Pure functions: no cookies, no store, no Next. session.ts applies them.
 */
import type { OrgType, Role } from '@identlayer/core'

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
 * Officer, deputy, owner, admin and managed-officer accounts must use
 * multi-factor sign-in (brief, section 5). Agents and viewers need not.
 */
export function roleRequiresMfa(role: Role): boolean {
  return role !== 'agent' && role !== 'viewer'
}

export function mfaSatisfied(user: Pick<SessionUser, 'role' | 'aal'>): boolean {
  return !roleRequiresMfa(user.role) || user.aal === 'aal2'
}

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

/** Where a person lands after sign-in: the surface their work happens on. */
export function homePathFor(user: Pick<SessionUser, 'role' | 'orgType'>): string {
  if (user.orgType === 'developer') return '/developer'
  if (user.orgType === 'managed_service') return '/desk'
  if (user.orgType === 'platform') return '/admin'
  return user.role === 'officer' || user.role === 'deputy_officer' ? '/console' : '/app'
}

/**
 * Parse the `aal` claim of a session token. Anything but `aal2` counts as a
 * single factor, so a missing or odd claim never unlocks a privileged role.
 */
export function aalFromClaim(claim: unknown): 'aal1' | 'aal2' {
  return claim === 'aal2' ? 'aal2' : 'aal1'
}
