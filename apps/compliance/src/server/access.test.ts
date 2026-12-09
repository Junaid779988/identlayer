import { describe, expect, it } from 'vitest'
import { aalFromClaim, gateFor, homePathFor, mfaSatisfied, roleRequiresMfa, surfaceAllows, SURFACES, type SessionUser, type SurfaceId } from './access'
import { DEMO_ORGS, PERSONAS, type PersonaId } from './personas'

function user(id: PersonaId, aal: 'aal1' | 'aal2' = 'aal2'): SessionUser {
  const persona = PERSONAS.find((item) => item.id === id)
  const org = Object.values(DEMO_ORGS).find((item) => item.id === persona?.orgId)
  if (!persona || !org) throw new Error(id)
  return { userId: persona.userId, orgId: org.id, role: persona.role, orgType: org.type, displayName: persona.displayName, orgName: org.name, aal }
}

/** Which surfaces each demo person may open. Anything not listed must be refused. */
const EXPECTED: Record<PersonaId, SurfaceId[]> = {
  owner: ['workspace', 'console', 'billing'],
  officer: ['workspace', 'console'],
  deputy: ['workspace', 'console'],
  agent: ['workspace'],
  'agent-2': ['workspace'],
  viewer: ['workspace'],
  'developer-owner': ['developer'],
  'developer-member': ['developer'],
  'managed-officer': ['desk'],
  'platform-admin': ['admin'],
  /* The dealer workspace (M12) sits inside the workspace and console surfaces: /dealer and /dealer/officer. */
  'dealer-officer': ['workspace', 'console'],
  'dealer-sales': ['workspace'],
  /* The engagement workspace (M13) sits inside the workspace and console surfaces: /provider and /provider/officer. */
  'csp-officer': ['workspace', 'console'],
  'csp-staff': ['workspace'],
  'auditors-officer': ['workspace', 'console'],
  'auditors-staff': ['workspace'],
}

describe('surface gates', () => {
  it('opens exactly the listed surfaces to each persona', () => {
    for (const persona of PERSONAS) {
      const allowed = SURFACES.filter((surface) => surfaceAllows(surface, user(persona.id)))
      expect(allowed, persona.id).toEqual(SURFACES.filter((surface) => EXPECTED[persona.id].includes(surface)))
    }
  })

  it('turns an agent away from the console with "wrong_role", not an error', () => {
    const gate = gateFor('console', user('agent'))
    expect(gate).toMatchObject({ ok: false, reason: 'wrong_role' })
  })

  it('keeps developers, the desk and the platform team out of a brokerage, and the other way round', () => {
    for (const id of ['developer-owner', 'managed-officer', 'platform-admin'] as const) {
      expect(gateFor('workspace', user(id)).ok, id).toBe(false)
      expect(gateFor('console', user(id)).ok, id).toBe(false)
    }
    for (const surface of ['developer', 'desk', 'admin'] as const) expect(gateFor(surface, user('owner')).ok, surface).toBe(false)
  })

  it('sends a signed-out visitor to sign in', () => {
    for (const surface of SURFACES) expect(gateFor(surface, null)).toEqual({ ok: false, reason: 'signed_out' })
  })

  it('lands each person on the surface their work happens on', () => {
    const homes = Object.fromEntries(PERSONAS.map((persona) => [persona.id, homePathFor(user(persona.id))]))
    expect(homes).toEqual({
      owner: '/app',
      officer: '/console',
      deputy: '/console',
      agent: '/app',
      'agent-2': '/app',
      viewer: '/app',
      'developer-owner': '/developer',
      'developer-member': '/developer',
      'managed-officer': '/desk',
      'platform-admin': '/admin',
      /* homePathFor knows surfaces only. A dealer persona's sign-in lands on its `home` instead (personas.ts). */
      'dealer-officer': '/console',
      'dealer-sales': '/app',
      'csp-officer': '/console',
      'csp-staff': '/app',
      'auditors-officer': '/console',
      'auditors-staff': '/app',
    })
    /* Home is always a surface the person may open. */
    for (const persona of PERSONAS) {
      const home = homePathFor(user(persona.id))
      const surface = ({ '/app': 'workspace', '/console': 'console', '/developer': 'developer', '/desk': 'desk', '/admin': 'admin' } as const)[home]
      expect(surface && gateFor(surface, user(persona.id)).ok, persona.id).toBe(true)
    }
  })
})

describe('multi-factor sign-in', () => {
  it('is required for every role except agent and viewer', () => {
    expect((['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer'] as const).filter(roleRequiresMfa)).toEqual(['owner', 'admin', 'officer', 'deputy_officer'])
  })

  it('stops a privileged role with one factor, after the role check', () => {
    expect(gateFor('console', user('officer', 'aal1'))).toMatchObject({ ok: false, reason: 'mfa_required' })
    expect(gateFor('desk', user('managed-officer', 'aal1'))).toMatchObject({ ok: false, reason: 'mfa_required' })
    expect(gateFor('admin', user('platform-admin', 'aal1'))).toMatchObject({ ok: false, reason: 'mfa_required' })
    /* Wrong place first: someone who may not open the surface is never asked for a code. */
    expect(gateFor('admin', user('officer', 'aal1'))).toMatchObject({ ok: false, reason: 'wrong_role' })
    expect(gateFor('workspace', user('agent', 'aal1')).ok).toBe(true)
    expect(mfaSatisfied({ role: 'viewer', aal: 'aal1' })).toBe(true)
  })

  it('reads only "aal2" as a second factor', () => {
    expect(aalFromClaim('aal2')).toBe('aal2')
    for (const claim of ['aal1', 'AAL2', '', undefined, null, 2, true, { aal: 'aal2' }]) expect(aalFromClaim(claim)).toBe('aal1')
  })
})
