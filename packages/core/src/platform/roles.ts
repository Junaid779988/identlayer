/**
 * Roles and the one access rule every data path shares: who may see
 * officer-only content (reports and the events about them).
 *
 * Source: docs/SCHEMA_PROPOSAL.md, "Decisions and reports": reports are
 * "readable by officer, deputy_officer and owner only", and there is no policy
 * at all for agent, viewer or developer organisations.
 */

export const ROLES = ['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer'] as const
export type Role = (typeof ROLES)[number]

export const ORG_TYPES = ['brokerage', 'developer', 'managed_service', 'platform'] as const
export type OrgType = (typeof ORG_TYPES)[number]

/**
 * A viewing role. `developer` is not a membership role: it stands for any
 * member of a developer organisation looking at a shared file.
 */
export type ViewerRole = Role | 'developer'

/** Who is asking. The app builds this on the server from `memberships`. */
export interface Caller {
  userId: string
  /** The organisation the caller is a member of. */
  orgId: string
  role: Role
  orgType: OrgType
}

const OFFICER_ONLY_ROLES: readonly ViewerRole[] = ['officer', 'deputy_officer', 'owner']
const DECIDING_ROLES: readonly Role[] = ['officer', 'deputy_officer']

/**
 * True only for officer, deputy officer and owner. Every other role, known or
 * unknown, is refused, so a new role is locked out until someone adds it here.
 */
export function roleSeesOfficerOnly(role: ViewerRole): boolean {
  return OFFICER_ONLY_ROLES.includes(role)
}

/** True for the two roles that may record a decision. */
export function roleMayDecide(role: Role): boolean {
  return DECIDING_ROLES.includes(role)
}

/**
 * Whether a caller may see officer-only content of `targetOrgId`.
 *
 * - Developer and platform organisations: never. (Platform admins go through
 *   the emergency access flow, which is not part of this module.)
 * - Brokerage: officer, deputy officer or owner of that same organisation.
 * - Managed service: officer or deputy officer who is assigned to the client
 *   organisation. `isAssigned` is looked up by the store.
 */
export function callerSeesOfficerOnly(caller: Caller, targetOrgId: string, isAssigned: boolean): boolean {
  if (caller.orgType === 'brokerage') {
    return caller.orgId === targetOrgId && roleSeesOfficerOnly(caller.role)
  }
  if (caller.orgType === 'managed_service') {
    if (caller.orgId === targetOrgId) return roleSeesOfficerOnly(caller.role)
    return isAssigned && roleMayDecide(caller.role)
  }
  return false
}
