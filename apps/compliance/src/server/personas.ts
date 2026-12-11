/**
 * The demo people and organisations. Fixed ids, so the seed is deterministic
 * and the demo sign-in page can name them. Everyone here is invented: every
 * name contains "Demo" (brief, section 2 rule 5).
 */
import type { OrgType, Role, SectorPackId } from '@identlayer/core'

export const DEMO_ORGS = {
  realty: { id: 'org-demo-realty', name: 'Demo Realty', type: 'brokerage', packs: ['ae.real_estate'] },
  estates: { id: 'org-demo-estates', name: 'Demo Estates', type: 'brokerage', packs: ['ae.real_estate'] },
  developments: { id: 'org-demo-developments', name: 'Demo Developments', type: 'developer', packs: [] },
  desk: { id: 'org-demo-compliance-desk', name: 'Demo Compliance Desk', type: 'managed_service', packs: [] },
  platform: { id: 'org-demo-platform', name: 'Demo Platform', type: 'platform', packs: [] },
  /* M12: a dealer in precious metals and stones. A demo organisation only: the sector is not open to customers (src/config/availability.ts). */
  dealer: { id: 'org-demo-gold', name: 'Demo Gold and Gems', type: 'brokerage', packs: ['ae.dpms'] },
  /* M13: a corporate service provider and an audit firm, on one engagement workspace (/provider). Demo organisations only: neither sector is open to customers (src/config/availability.ts). */
  csp: { id: 'org-demo-corporate-services', name: 'Demo Corporate Services', type: 'brokerage', packs: ['ae.csp'] },
  auditors: { id: 'org-demo-audit', name: 'Demo Audit and Accounting', type: 'brokerage', packs: ['ae.auditors'] },
} as const satisfies Record<string, { id: string; name: string; type: OrgType; packs: readonly SectorPackId[] }>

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
  { id: 'dealer-officer', userId: 'user-demo-dealer-officer', displayName: 'Rashid Demo', orgId: DEMO_ORGS.dealer.id, role: 'officer' },
  { id: 'dealer-sales', userId: 'user-demo-dealer-sales', displayName: 'Aisha Demo', orgId: DEMO_ORGS.dealer.id, role: 'agent' },
  /* Leftovers pass (11 December 2026): the dealer's owner, so the owner's pages (the team page's managed desk officer upload among them) can be driven in a browser. */
  { id: 'dealer-owner', userId: 'user-demo-dealer-owner', displayName: 'Mansour Demo', orgId: DEMO_ORGS.dealer.id, role: 'owner' },
  { id: 'csp-officer', userId: 'user-demo-csp-officer', displayName: 'Hamdan Demo', orgId: DEMO_ORGS.csp.id, role: 'officer' },
  { id: 'csp-staff', userId: 'user-demo-csp-staff', displayName: 'Reem Demo', orgId: DEMO_ORGS.csp.id, role: 'agent' },
  { id: 'auditors-officer', userId: 'user-demo-auditors-officer', displayName: 'Zayed Demo', orgId: DEMO_ORGS.auditors.id, role: 'officer' },
  { id: 'auditors-staff', userId: 'user-demo-auditors-staff', displayName: 'Dana Demo', orgId: DEMO_ORGS.auditors.id, role: 'agent' },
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

export function demoOrgById(id: string): { id: string; name: string; type: OrgType; packs: readonly SectorPackId[] } | null {
  return Object.values(DEMO_ORGS).find((org) => org.id === id) ?? null
}

/** A person's display name in local mode. In `supabase` mode names come from the auth profile. */
export function demoDisplayName(userId: string): string | null {
  return DEMO_PEOPLE.find((person) => person.userId === userId)?.displayName ?? null
}
