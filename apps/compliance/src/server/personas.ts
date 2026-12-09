/**
 * The demo people and organisations. Fixed ids, so the seed is deterministic
 * and the demo sign-in page can name them. Everyone here is invented: every
 * name contains "Demo" (brief, section 2 rule 5).
 */
import type { OrgType, Role } from '@identlayer/core'

export const DEMO_ORGS = {
  realty: { id: 'org-demo-realty', name: 'Demo Realty', type: 'brokerage' },
  estates: { id: 'org-demo-estates', name: 'Demo Estates', type: 'brokerage' },
  developments: { id: 'org-demo-developments', name: 'Demo Developments', type: 'developer' },
  desk: { id: 'org-demo-compliance-desk', name: 'Demo Compliance Desk', type: 'managed_service' },
  platform: { id: 'org-demo-platform', name: 'Demo Platform', type: 'platform' },
} as const satisfies Record<string, { id: string; name: string; type: OrgType }>

export interface DemoPerson {
  userId: string
  displayName: string
  orgId: string
  role: Role
}

export interface Persona extends DemoPerson {
  /** The value of the persona cookie, and the id of the button on the demo sign-in page. */
  id: string
}

/** The people you can sign in as in local mode. There are no passwords. */
export const PERSONAS = [
  { id: 'owner', userId: 'user-demo-owner', displayName: 'Omar Demo', orgId: DEMO_ORGS.realty.id, role: 'owner' },
  { id: 'officer', userId: 'user-demo-officer', displayName: 'Sara Demo', orgId: DEMO_ORGS.realty.id, role: 'officer' },
  { id: 'deputy', userId: 'user-demo-deputy', displayName: 'Layla Demo', orgId: DEMO_ORGS.realty.id, role: 'deputy_officer' },
  { id: 'agent', userId: 'user-demo-agent', displayName: 'Demo Agent', orgId: DEMO_ORGS.realty.id, role: 'agent' },
  { id: 'agent-2', userId: 'user-demo-agent-2', displayName: 'Noor Demo', orgId: DEMO_ORGS.realty.id, role: 'agent' },
  { id: 'viewer', userId: 'user-demo-viewer', displayName: 'Hana Demo', orgId: DEMO_ORGS.realty.id, role: 'viewer' },
  { id: 'developer-owner', userId: 'user-demo-developer-owner', displayName: 'Yousef Demo', orgId: DEMO_ORGS.developments.id, role: 'owner' },
  { id: 'developer-member', userId: 'user-demo-developer-member', displayName: 'Mariam Demo', orgId: DEMO_ORGS.developments.id, role: 'viewer' },
  { id: 'managed-officer', userId: 'user-demo-managed-officer', displayName: 'Fatima Demo', orgId: DEMO_ORGS.desk.id, role: 'officer' },
  { id: 'platform-admin', userId: 'user-demo-platform-admin', displayName: 'Adam Demo', orgId: DEMO_ORGS.platform.id, role: 'admin' },
] as const satisfies readonly Persona[]

export type PersonaId = (typeof PERSONAS)[number]['id']

/** Demo people who exist in the data but cannot be signed in as. */
export const OTHER_DEMO_PEOPLE = [
  { userId: 'user-demo-estates-owner', displayName: 'Khalid Demo', orgId: DEMO_ORGS.estates.id, role: 'owner' },
  { userId: 'user-demo-estates-agent', displayName: 'Rania Demo', orgId: DEMO_ORGS.estates.id, role: 'agent' },
  { userId: 'user-demo-desk-owner', displayName: 'Salma Demo', orgId: DEMO_ORGS.desk.id, role: 'owner' },
] as const satisfies readonly DemoPerson[]

export const DEMO_PEOPLE: readonly DemoPerson[] = [...PERSONAS, ...OTHER_DEMO_PEOPLE]

export function personaById(id: string | undefined): Persona | null {
  return PERSONAS.find((persona) => persona.id === id) ?? null
}

export function demoOrgById(id: string): { id: string; name: string; type: OrgType } | null {
  return Object.values(DEMO_ORGS).find((org) => org.id === id) ?? null
}

/** A person's display name in local mode. In `supabase` mode names come from the auth profile. */
export function demoDisplayName(userId: string): string | null {
  return DEMO_PEOPLE.find((person) => person.userId === userId)?.displayName ?? null
}
