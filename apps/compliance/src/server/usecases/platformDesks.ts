/**
 * The platform team's organisation and desk tools (/admin and /admin/desks):
 * create a developer or managed service organisation with its first owner,
 * add officers to a desk, and assign desk officers to client brokerages as
 * the named officer or to assist (brief, section 8, "Managed service": "our
 * officers are named as a client's compliance officer ... Access is scoped
 * per client, and every action is logged under the client's audit trail").
 *
 * Assigning an officer is an operator act: in supabase mode only the service
 * role writes managed_assignments (20261208100300_row_level_security.sql), so
 * every write goes through a narrow system port operation. Each change is one
 * write with its events: officer-only on the client's chain and the desk's,
 * and a plain line on the platform's own chain. The reason is kept as a hash
 * only, like the emergency state's (events carry no free text).
 *
 * Nothing here decides on a party or reads a client's records.
 */
import { currentSubscription, managedServicePlan, sha256Hex, type ManagedServicePlan } from '@identlayer/core'
import { z } from 'zod'
import { savedName } from './_names'
import { AccountExistsError } from '../gateways/types'
import { demoDisplayName } from '../personas'
import { emit, organisationHasOfficer, parse, reconcileOwnerLinksIfFirstOfficer, UseCaseError, type Ctx } from './_ctx'
import { requirePlatformStaff } from './platformAdmin'
import { takeBackAccount } from './_undo'

const name = savedName(2, 160)
const person = z.string().trim().min(2).max(120)

export const createOrganisationForPlatformInput = z.object({
  type: z.enum(['developer', 'managed_service']),
  name,
  ownerName: person,
  ownerEmail: z.email().max(254),
})
export type CreateOrganisationForPlatformInput = z.input<typeof createOrganisationForPlatformInput>

/**
 * Make a developer or managed service organisation and invite its first
 * owner (in local mode an account on this computer; in supabase mode
 * Supabase Auth's invitation email). The organisation, the membership and
 * their events are one write; if it fails the new account is taken back.
 */
export async function createOrganisationForPlatform(ctx: Ctx, input: CreateOrganisationForPlatformInput): Promise<{ orgId: string }> {
  const staff = requirePlatformStaff(ctx)
  const data = parse(createOrganisationForPlatformInput, input)
  let madeUserId: string | null = null
  try {
    return await ctx.system.atomically(async () => {
      const { orgId } = await ctx.system.createOrganisation({ name: data.name, at: ctx.now, type: data.type, actor: staff.userId })
      const account = await ctx.gateways.accounts
        .create({ orgId, displayName: data.ownerName, email: data.ownerEmail, redirectTo: `${ctx.baseUrl}/auth/callback` })
        .catch((error: unknown) => {
          if (error instanceof AccountExistsError) throw new UseCaseError('conflict', 'An account with this email already exists', ['ownerEmail'])
          throw error
        })
      madeUserId = account.userId
      if ((await ctx.system.addFirstOwner({ orgId, userId: account.userId, at: ctx.now })) !== 'added') throw new UseCaseError('conflict', 'The organisation could not be set up. Try again.')
      await emit(ctx, {
        subjectType: 'organisation',
        subjectId: ctx.orgId,
        kind: 'platform.organisation_created',
        summary: data.type === 'developer' ? 'Developer organisation created' : 'Managed service desk created',
        payload: { orgId, type: data.type },
      })
      return { orgId }
    })
  } catch (error) {
    if (madeUserId !== null) await takeBackAccount({ accounts: ctx.gateways.accounts, system: ctx.system }, { userId: madeUserId, orgId: null, at: ctx.now })
    throw error
  }
}

/* Desks -------------------------------------------------------------------- */

export interface DeskPerson {
  userId: string
  name: string | null
  role: string
}

export interface DeskView {
  orgId: string
  name: string
  officers: DeskPerson[]
  /** `clientPlan`: the client's plan recorded when the assignment was made; null for one made before it was recorded (trusts leftovers pass). */
  assignments: Array<{ id: string; clientOrgId: string; clientName: string; person: DeskPerson; namedAsOfficer: boolean; since: string; clientPlan: ManagedServicePlan | null }>
}

export interface DesksForPlatform {
  desks: DeskView[]
  /**
   * Brokerages a desk officer can be assigned to, each with the desk officer named for it, if any, and whether its
   * plan includes the managed service (copy pass, 11 December 2026: the flag was stored and never read here).
   */
  clients: Array<{ orgId: string; name: string; namedBy: { deskName: string; person: DeskPerson } | null; plan: ManagedServicePlan }>
}

/**
 * Copy pass (11 December 2026): the plan a client brokerage is on, as core `managedServicePlan` reads it from the
 * billing record (the live subscription's `managedService`, else the plan chosen at setup). Read for the platform
 * team so /admin/desks can warn, never block, before a desk officer is named for a client on a self-serve plan.
 */
async function clientPlan(ctx: Ctx, org: { id: string; plan: string | null }): Promise<ManagedServicePlan> {
  const subscription = currentSubscription(await ctx.gateways.billingRecords.list(org.id))
  const setup = org.plan === null ? undefined : ctx.gateways.billing.plans().find((plan) => plan.id === org.plan)
  return managedServicePlan({ subscription, setupPlanManaged: setup === undefined ? null : setup.managedService })
}

async function nameOf(ctx: Ctx, userId: string): Promise<string | null> {
  const demo = demoDisplayName(userId)
  if (demo !== null) return demo
  try {
    const found = (await ctx.gateways.accounts.get(userId))?.displayName.trim() ?? ''
    return found.length > 0 ? found : null
  } catch {
    return null
  }
}

export async function desksForPlatform(ctx: Ctx): Promise<DesksForPlatform> {
  requirePlatformStaff(ctx)
  const raw = await ctx.system.managedDesks()
  const desks: DeskView[] = []
  for (const desk of raw) {
    const officers: DeskPerson[] = []
    for (const officer of desk.officers) officers.push({ userId: officer.userId, role: officer.role, name: await nameOf(ctx, officer.userId) })
    const byId = new Map(officers.map((officer) => [officer.userId, officer]))
    desks.push({
      orgId: desk.orgId,
      name: desk.name,
      officers,
      assignments: desk.assignments.map((row) => ({ ...row, person: byId.get(row.userId) ?? { userId: row.userId, role: 'officer', name: null } })),
    })
  }
  const brokerages = (await ctx.system.platformOrganisations()).filter((org) => org.type === 'brokerage')
  const clients: DesksForPlatform['clients'] = []
  for (const org of brokerages) {
    const plan = await clientPlan(ctx, org)
    let namedBy: DesksForPlatform['clients'][number]['namedBy'] = null
    for (const desk of desks) {
      const named = desk.assignments.find((row) => row.clientOrgId === org.id && row.namedAsOfficer)
      if (named) {
        namedBy = { deskName: desk.name, person: named.person }
        break
      }
    }
    clients.push({ orgId: org.id, name: org.name, namedBy, plan })
  }
  return { desks, clients }
}

export const addDeskOfficerInput = z.object({
  managedOrgId: z.string().min(1).max(120),
  name: person,
  email: z.email().max(254),
  role: z.enum(['officer', 'deputy_officer']),
})
export type AddDeskOfficerInput = z.input<typeof addDeskOfficerInput>

/** Invite a new officer or deputy to a desk. Officers and deputies sign in with a second factor. */
export async function addDeskOfficer(ctx: Ctx, input: AddDeskOfficerInput): Promise<{ userId: string }> {
  const staff = requirePlatformStaff(ctx)
  const data = parse(addDeskOfficerInput, input)
  const desk = (await ctx.system.managedDesks()).find((item) => item.orgId === data.managedOrgId)
  if (desk === undefined) throw new UseCaseError('not_found', 'Not found')
  const account = await ctx.gateways.accounts
    .create({ orgId: data.managedOrgId, displayName: data.name, email: data.email, redirectTo: `${ctx.baseUrl}/auth/callback` })
    .catch((error: unknown) => {
      if (error instanceof AccountExistsError) throw new UseCaseError('conflict', 'An account with this email already exists', ['email'])
      throw error
    })
  let added: 'added' | 'refused' | 'not_found'
  try {
    added = await ctx.system.addDeskOfficer({ managedOrgId: data.managedOrgId, userId: account.userId, role: data.role, actor: staff.userId, at: ctx.now })
  } catch (error) {
    await takeBackAccount({ accounts: ctx.gateways.accounts, system: ctx.system }, { userId: account.userId, orgId: null, at: ctx.now })
    throw error
  }
  if (added !== 'added') {
    await takeBackAccount({ accounts: ctx.gateways.accounts, system: ctx.system }, { userId: account.userId, orgId: null, at: ctx.now })
    throw new UseCaseError(added === 'not_found' ? 'not_found' : 'conflict', 'The officer could not be added')
  }
  return { userId: account.userId }
}

export const DESK_ASSIGNMENTS = ['named', 'assisting', 'none'] as const

export const assignDeskOfficerInput = z.object({
  managedOrgId: z.string().min(1).max(120),
  clientOrgId: z.string().min(1).max(120),
  userId: z.string().min(1).max(120),
  assignment: z.enum(DESK_ASSIGNMENTS),
  /** Why, in the operator's words. Kept as a hash in the events, like the emergency state's reason. */
  reason: z.string().trim().min(10).max(500),
})
export type AssignDeskOfficerInput = z.input<typeof assignDeskOfficerInput>

/**
 * Assign a desk officer to a client brokerage as its named officer (who may
 * decide for it) or to assist (who may not), change it, or end it. Ending or
 * changing takes effect on the officer's next request: every desk read checks
 * the assignment as it stands.
 */
export async function assignDeskOfficer(ctx: Ctx, input: AssignDeskOfficerInput): Promise<{ outcome: 'recorded' | 'unchanged'; clientPlan: ManagedServicePlan }> {
  const staff = requirePlatformStaff(ctx)
  const data = parse(assignDeskOfficerInput, input)
  const reasonHash = sha256Hex(data.reason)
  /* A desk officer named for a client with no officer of its own is that client's first officer (gaps pass). */
  const hadOfficer = data.assignment !== 'named' || (await organisationHasOfficer(ctx, data.clientOrgId))
  /* Trusts leftovers pass: the plan as it stands now is recorded with a new assignment, so /admin/desks shows the plan at the naming, not today's. */
  const client = (await ctx.system.platformOrganisations()).find((org) => org.id === data.clientOrgId)
  const planNow: ManagedServicePlan = client === undefined ? 'unknown' : await clientPlan(ctx, client)
  const outcome = await ctx.system.atomically(async () => {
    const result = await ctx.system.setManagedAssignment({ managedOrgId: data.managedOrgId, clientOrgId: data.clientOrgId, userId: data.userId, assignment: data.assignment, actor: staff.userId, reasonHash, at: ctx.now, clientPlan: planNow })
    if (result === 'recorded') {
      await emit(ctx, {
        subjectType: 'organisation',
        subjectId: ctx.orgId,
        kind: 'platform.desk_assignment_changed',
        summary: data.assignment === 'none' ? 'Desk assignment ended' : data.assignment === 'named' ? 'Desk officer named for a client' : 'Desk officer assigned to assist a client',
        payload: { managedOrgId: data.managedOrgId, clientOrgId: data.clientOrgId, userId: data.userId, assignment: data.assignment, reasonHash },
      })
    }
    return result
  })
  if (outcome === 'not_found') throw new UseCaseError('not_found', 'Not found')
  if (outcome === 'refused') throw new UseCaseError('invalid_input', 'Only a desk officer or deputy can be assigned, and only to a brokerage')
  if (outcome === 'conflict') throw new UseCaseError('conflict', 'Another desk officer is named for this client. Change that assignment first.')
  /* Committed: links a companyStructureChanged webhook deferred for the client are recorded now, officer-only (jobs/run.ts). */
  if (outcome === 'recorded') await reconcileOwnerLinksIfFirstOfficer(ctx, data.clientOrgId, hadOfficer)
  /* Copy pass: the client's plan is returned, never checked: a client on a self-serve plan can still be given a desk officer (a warning on /admin/desks). */
  return { outcome, clientPlan: planNow }
}
