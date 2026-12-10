/**
 * Who must use a second factor, and whether a session has (brief, section 5:
 * "Officer, deputy, owner, admin and managed-officer accounts must use
 * multi-factor sign-in"; agents and viewers need not). Pure functions; the
 * app's gates (apps/compliance/src/server/access.ts) apply them, and the
 * memberships it writes record `mfaRequired` from `roleRequiresMfa`.
 *
 * Every role but agent and viewer needs it, so a role added later is asked
 * for a second factor until someone decides otherwise.
 */
import type { Role } from './roles'

/** The session's authenticator assurance level: `aal2` once a second factor was used. */
export type AssuranceLevel = 'aal1' | 'aal2'

export function roleRequiresMfa(role: Role): boolean {
  return role !== 'agent' && role !== 'viewer'
}

/** True when the role needs no second factor, or the session has used one. */
export function mfaSatisfied(user: { role: Role; aal: AssuranceLevel }): boolean {
  return !roleRequiresMfa(user.role) || user.aal === 'aal2'
}
