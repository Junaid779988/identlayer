/**
 * From a Supabase session to the app's SessionUser: who they are comes from
 * Supabase Auth, what they may do comes only from their membership rows.
 * Pure, so it is tested without Next or a database.
 */
import type { UserMembership } from '@identlayer/db'
import type { SessionUser } from '../access'
import type { AuthUser } from './provider'

/**
 * The membership a session works in. Someone in more than one organisation
 * works in the one they chose last (`preferredOrgId`, from a cookie), or
 * otherwise in the oldest. Nobody gets a membership they do not have.
 */
export function chooseMembership(memberships: readonly UserMembership[], preferredOrgId?: string | null): UserMembership | null {
  if (memberships.length === 0) return null
  const preferred = preferredOrgId ? memberships.find((row) => row.orgId === preferredOrgId) : undefined
  if (preferred !== undefined) return preferred
  return [...memberships].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.orgId.localeCompare(b.orgId))[0] ?? null
}

/** The name the app shows: the one given at sign-up, else the part of the email before the @, else a plain word. */
export function displayNameFor(user: AuthUser): string {
  if (user.displayName !== null && user.displayName.length > 0) return user.displayName
  const local = user.email?.split('@')[0]?.trim()
  return local !== undefined && local.length > 0 ? local : 'Signed in'
}

export function sessionUserFrom(user: AuthUser, membership: UserMembership): SessionUser {
  return {
    userId: user.userId,
    orgId: membership.orgId,
    role: membership.role,
    orgType: membership.orgType,
    displayName: displayNameFor(user),
    orgName: membership.orgName,
    aal: user.aal,
    sectorPackId: membership.sectorPackId ?? null,
  }
}

/** The whole mapping: null when the person has no membership anywhere. */
export function mapSession(user: AuthUser, memberships: readonly UserMembership[], preferredOrgId?: string | null): SessionUser | null {
  const membership = chooseMembership(memberships, preferredOrgId)
  return membership === null ? null : sessionUserFrom(user, membership)
}
