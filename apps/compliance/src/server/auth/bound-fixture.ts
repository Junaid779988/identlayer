/**
 * Test fixture for the *.postgres.test.ts files that run use-cases on stores
 * bound to each signed-in person, as in supabase mode (./bound-store.ts,
 * personBase() in ../context.ts). Not imported by the app.
 *
 * It writes organisations, people, memberships and an accepted officer
 * approval for each organisation through the service role store, as sign-up,
 * onboarding and the platform would, then gives:
 *  - `as(caller)`: what context.ts builds for a signed-in person, on a store
 *    bound to them, at aal2 for roles that need the second factor;
 *  - `viaLink(token)`: a buyer link opened as the app opens it, on the
 *    service role store scoped by the app;
 *  - `raw(userId)`: a store bound to the person with none of the app's
 *    scoping, as the Data API would serve them, to check the database itself.
 */
import { approvedRowId, createSlidingWindowRateLimiter, type Caller, type Store } from '@identlayer/core'
import { atomically, createPostgresStore } from '@identlayer/db'
import type { TestDatabase } from '@identlayer/db/testing'
import { TEST_BASE_URL, TEST_CLOCK } from '../../test/harness'
import { buildLinkCtx, buildUserCtx, type CtxBase } from '../ctx-factory'
import { createMemoryGateways } from '../gateways'
import { createSystemPort } from '../system'
import { openPartyLink, UseCaseError, type Ctx } from '../usecases'
import { storeBoundToPerson } from './bound-store'

export interface BoundOrganisation {
  id: string
  slug: string
  pack: string
  /** The person whose approval as officer the platform accepted. */
  officer: string
}

export const boundOrganisation = (id: string, slug: string, pack: string) => ({
  id,
  type: 'brokerage' as const,
  name: `Demo ${slug}`,
  slug,
  tradeLicenceNumber: 'DEMO-TL-BOUND',
  licensingAuthority: 'Demo Licensing Authority',
  jurisdictionKind: 'mainland' as const,
  goamlOrgReference: null,
  branding: {},
  sectorPackIds: [pack],
  plan: null,
})

export const boundCaller = (userId: string, orgId: string, role: Caller['role']): Caller => ({ userId, orgId, role, orgType: 'brokerage' })

/** A use-case's outcome as a word: `ok`, a UseCaseError code, or the error's name and message. */
export async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return error instanceof Error ? `${error.name}: ${error.message}` : 'error'
  }
}

export async function boundWorld(db: TestDatabase, organisations: readonly BoundOrganisation[], callers: readonly Caller[], options: { now?: Date; atomically?: boolean } = {}) {
  const bare: Store = createPostgresStore(db.client)
  const people = new Set(callers.map((c) => c.userId))
  for (const userId of people) await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [userId])
  for (const org of organisations) await bare.organisations.insert(boundOrganisation(org.id, org.slug, org.pack))
  for (const c of callers) await bare.memberships.insert(c.orgId, { userId: c.userId, role: c.role, mfaRequired: c.role !== 'agent' && c.role !== 'viewer' })
  for (const org of organisations) {
    const submission = crypto.randomUUID()
    const approval = { userId: org.officer, kind: 'officer' as const, outsourced: false, moetApprovalReference: 'DEMO-MOET-BOUND', documentPath: `uploads/${org.id}/officer/demo.pdf` }
    await bare.officerApprovals.append(org.id, { id: submission, ...approval, approvedAt: null })
    await bare.officerApprovals.append(org.id, { id: approvedRowId(submission), ...approval, approvedAt: TEST_CLOCK.toISOString() })
  }
  const memory = createMemoryGateways()
  /*
   * In supabase mode the identity gateway is Sumsub (createProductionGateways), and the database takes
   * only that provider. Here the simulator answers, under Sumsub's name, so the link flow can run without keys.
   */
  const simulator = memory.identity
  const gateways = {
    ...memory,
    identity: {
      ...simulator,
      provider: 'sumsub',
      startCheck: async (input: Parameters<typeof simulator.startCheck>[0]) => ({ ...(await simulator.startCheck(input)), provider: 'sumsub' }),
      fetchResult: async (input: Parameters<typeof simulator.fetchResult>[0]) => ({ ...(await simulator.fetchResult(input)), provider: 'sumsub' }),
    },
  }
  /* `atomically`: one database transaction around a multi-row write, as getSupabaseSystemOptions() gives in supabase mode. */
  const system = createSystemPort(bare, options.atomically === true ? { atomically: (fn) => atomically(db.client, fn) } : {})
  const now = options.now ?? TEST_CLOCK
  const base: CtxBase = { store: bare, gateways, baseUrl: TEST_BASE_URL, now, system }
  const aalOf = (who: Caller): 'aal1' | 'aal2' => (who.role === 'agent' || who.role === 'viewer' ? 'aal1' : 'aal2')
  const as = (who: Caller, aal: 'aal1' | 'aal2' = aalOf(who)): Ctx => buildUserCtx({ ...base, store: storeBoundToPerson(db.client, { userId: who.userId, aal }) }, who)
  const viaLink = async (token: string): Promise<Ctx> => {
    const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => now.getTime() })
    const result = await openPartyLink({ system, now, rateLimiter: limiter }, { token, clientKey: 'bound' })
    if (!result.ok) throw new Error(result.reason)
    return buildLinkCtx(base, result.actor)
  }
  const raw = (userId: string, aal: 'aal1' | 'aal2' = 'aal2'): Store => storeBoundToPerson(db.client, { userId, aal })
  return { bare, base, gateways, system, as, viaLink, raw }
}
