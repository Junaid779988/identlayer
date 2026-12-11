import { describe, expect, it } from 'vitest'
import { aalFromClaim, consoleRailKindFor, gateFor, homePathFor, mfaSatisfied, roleRequiresMfa, surfaceAllows, SURFACES, type SessionUser, type SurfaceId } from './access'
import fs from 'node:fs'
import path from 'node:path'
import { DEMO_ORGS, PERSONAS, type PersonaId } from './personas'

function user(id: PersonaId, aal: 'aal1' | 'aal2' = 'aal2'): SessionUser {
  const persona = PERSONAS.find((item) => item.id === id)
  const org = Object.values(DEMO_ORGS).find((item) => item.id === persona?.orgId)
  if (!persona || !org) throw new Error(id)
  return { userId: persona.userId, orgId: org.id, role: persona.role, orgType: org.type, displayName: persona.displayName, orgName: org.name, aal, sectorPackId: org.packs[0] ?? null }
}

/** The page.tsx that answers an address, looking through route groups, or null. Dynamic segments are not followed: a home is never one. */
const appDir = path.resolve(import.meta.dirname, '../app')
function pageFor(address: string, dir: string = appDir, segments: string[] = address.split('/').filter(Boolean)): string | null {
  const entries = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []
  if (segments.length === 0 && entries.some((entry) => entry.isFile() && entry.name === 'page.tsx')) return path.join(dir, 'page.tsx')
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (/^\(.*\)$/.test(entry.name)) {
      const found = pageFor(address, path.join(dir, entry.name), segments)
      if (found !== null) return found
    } else if (segments.length > 0 && entry.name === segments[0]) {
      const found = pageFor(address, path.join(dir, entry.name), segments.slice(1))
      if (found !== null) return found
    }
  }
  return null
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
  /* Leftovers pass: the dealer's owner, as the brokerage's owner. */
  'dealer-owner': ['workspace', 'console', 'billing'],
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
      /* The sector workspaces (M12, M13) are homes of their own, inside the workspace and console surfaces. */
      'dealer-officer': '/dealer/officer',
      'dealer-sales': '/dealer',
      'dealer-owner': '/dealer',
      'csp-officer': '/provider/officer',
      'csp-staff': '/provider',
      'auditors-officer': '/provider/officer',
      'auditors-staff': '/provider',
    })
    /* Home is always a surface the person may open. */
    const SURFACE_OF: [string, SurfaceId][] = [
      ['/dealer/officer', 'console'],
      ['/provider/officer', 'console'],
      ['/dealer', 'workspace'],
      ['/provider', 'workspace'],
      ['/app', 'workspace'],
      ['/console', 'console'],
      ['/developer', 'developer'],
      ['/desk', 'desk'],
      ['/admin', 'admin'],
    ]
    for (const persona of PERSONAS) {
      const home = homePathFor(user(persona.id))
      const surface = SURFACE_OF.find(([prefix]) => home === prefix)?.[1]
      expect(surface && gateFor(surface, user(persona.id)).ok, persona.id).toBe(true)
    }
  })

  it("resolves every persona's home, and every role's home in every kind of organisation, to a built page", () => {
    const problems: string[] = []
    const check = (label: string, home: string) => {
      const page = pageFor(home)
      if (page === null) problems.push(`${label}: ${home} has no page`)
      else if (/<PlannedPage\b/.test(fs.readFileSync(page, 'utf8'))) problems.push(`${label}: ${home} is the "not built yet" page`)
    }
    for (const persona of PERSONAS) check(persona.id, homePathFor(user(persona.id)))
    const ROLES = ['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer'] as const
    for (const org of Object.values(DEMO_ORGS)) {
      for (const role of ROLES) check(`${org.name} ${role}`, homePathFor({ role, orgType: org.type, orgId: org.id, sectorPackId: org.packs[0] ?? null }))
    }
    expect(problems).toEqual([])
    /* The check itself finds a page through route groups, and refuses an address with none. */
    expect(pageFor('/provider/officer')).not.toBeNull()
    expect(pageFor('/no-such-home')).toBeNull()
  })

  it('sends a sector workspace that is not open to the organisation to the brokerage surfaces, never to a closed page', () => {
    /* A customer organisation (not a demo one) in a sector whose workspace is demo only. */
    expect(homePathFor({ role: 'agent', orgType: 'brokerage', orgId: 'org-0001', sectorPackId: 'ae.dpms' })).toBe('/app')
    expect(homePathFor({ role: 'officer', orgType: 'brokerage', orgId: 'org-0001', sectorPackId: 'ae.csp' })).toBe('/console')
    /* No sector known (a session that does not carry one) keeps the surface's home. */
    expect(homePathFor({ role: 'officer', orgType: 'brokerage', orgId: 'org-demo-gold' })).toBe('/console')
  })

  it('signs each persona in to the same home the rest of the app sends them to', () => {
    /* One rule: personas carry no home of their own (personas.ts). session-actions.ts redirects to homePathFor. */
    for (const persona of PERSONAS) expect('home' in persona, persona.id).toBe(false)
    const actions = fs.readFileSync(path.resolve(import.meta.dirname, 'session-actions.ts'), 'utf8')
    expect(actions).toMatch(/redirect\(homePathFor\(/)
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

describe('console rail by sector (dealer pass)', () => {
  it('draws the dealer officer rail for a dealer whose workspace is open, the brokerage rail otherwise, and asks the store when the session does not know', () => {
    expect(consoleRailKindFor({ orgId: DEMO_ORGS.dealer.id, sectorPackId: 'ae.dpms' })).toBe('dealer')
    /* Not a demo organisation: the dealer workspace is not open to it, so it is not sent to dealer pages (homePathFor does the same). */
    expect(consoleRailKindFor({ orgId: 'org-real-dealer', sectorPackId: 'ae.dpms' })).toBe('brokerage')
    expect(consoleRailKindFor({ orgId: DEMO_ORGS.dealer.id, sectorPackId: 'ae.real_estate' })).toBe('brokerage')
    expect(consoleRailKindFor({ orgId: DEMO_ORGS.dealer.id, sectorPackId: null })).toBe('brokerage')
    expect(consoleRailKindFor({ orgId: DEMO_ORGS.dealer.id })).toBeNull()
    /* Sector pass: a provider officer (ae.csp, ae.auditors) gets the engagement rail, while their workspace is open to the organisation. */
    expect(consoleRailKindFor({ orgId: DEMO_ORGS.csp.id, sectorPackId: 'ae.csp' })).toBe('provider')
    expect(consoleRailKindFor({ orgId: DEMO_ORGS.auditors.id, sectorPackId: 'ae.auditors' })).toBe('provider')
    expect(consoleRailKindFor({ orgId: 'org-real-provider', sectorPackId: 'ae.csp' })).toBe('brokerage')
  })
})
