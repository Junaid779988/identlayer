/** Shared by unit tests: an in-memory store seeded with the demo at a fixed clock. */
import { type Caller } from '@identlayer/core'
import { buildLinkCtx, buildSystemCtx, buildUserCtx, type CtxBase } from '../server/ctx-factory'
import { createMemoryGateways, type LocalGateways } from '../server/gateways'
import { createLocalHost, type LocalHost } from '../server/local-host'
import { DEMO_ORGS, DEMO_PEOPLE, PERSONAS, type PersonaId } from '../server/personas'
import { seedDemo, type SeedResult } from '../server/seed'
import { createSystemPort, type SystemPort } from '../server/system'
import type { Ctx, LinkActor } from '../server/usecases'

/** A Wednesday, so business day counts in tests do not start on a weekend. */
export const TEST_CLOCK = new Date('2026-12-09T06:00:00.000Z')
export const TEST_BASE_URL = 'https://demo.identlayer.test'

export interface Harness {
  host: LocalHost
  gateways: LocalGateways
  system: SystemPort
  seed: SeedResult
  /** "Now" for the contexts below. Starts at the seed clock. */
  now: Date
  as(persona: PersonaId, orgId?: string): Ctx
  asUser(userId: string, orgId?: string): Ctx
  viaLink(actor: LinkActor): Ctx
  asSystem(orgId: string, name?: string): Ctx
  base(): CtxBase
}

export function callerOf(userId: string): Caller {
  const person = DEMO_PEOPLE.find((item) => item.userId === userId)
  const org = Object.values(DEMO_ORGS).find((item) => item.id === person?.orgId)
  if (!person || !org) throw new Error(`Unknown demo person ${userId}`)
  return { userId: person.userId, orgId: person.orgId, role: person.role, orgType: org.type }
}

export async function seededHarness(options: { path?: string; clock?: Date; deskDemo?: boolean } = {}): Promise<Harness> {
  const host = await createLocalHost(options.path !== undefined ? { path: options.path } : {})
  const gateways = createMemoryGateways()
  const clock = options.clock ?? TEST_CLOCK
  const seed = await seedDemo(host, { clock, gateways, baseUrl: TEST_BASE_URL, ...(options.deskDemo === true ? { deskDemo: true } : {}) })
  const system = createSystemPort(host.store)
  const harness: Harness = {
    host,
    gateways,
    system,
    seed,
    now: clock,
    base: () => ({ store: host.store, gateways, baseUrl: TEST_BASE_URL, now: harness.now, system }),
    asUser: (userId, orgId) => buildUserCtx(harness.base(), callerOf(userId), orgId),
    as(persona, orgId) {
      const person = PERSONAS.find((item) => item.id === persona)
      if (!person) throw new Error(`Unknown persona ${persona}`)
      return harness.asUser(person.userId, orgId)
    },
    viaLink: (actor) => buildLinkCtx(harness.base(), actor),
    asSystem: (orgId, name = 'test') => buildSystemCtx(harness.base(), orgId, name),
  }
  return harness
}
