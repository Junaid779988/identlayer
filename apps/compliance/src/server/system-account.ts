/**
 * The system port's account operations: sign-up, the platform team's checks
 * and the emergency switch. Each needs more than the acting person's rights
 * (a new organisation has no members yet; a platform admin is not a member of
 * the organisations it checks), so each is narrow and returns names, states
 * and counts only. Nothing here reads a party, a decision, a report or an
 * officer-only event.
 *
 * Spread into createSystemPort (./system.ts).
 */
import {
  approvedRowId,
  EmergencyAccessRefusedError,
  EMERGENCY_EVENT,
  emergencyStateFrom,
  hashCanonical,
  mayRequestReset,
  officerApprovalState,
  OFFICER_APPROVAL_EVENT,
  parseReturnEventKind,
  returnEventKind,
  SECOND_FACTOR_RESET_EVENT,
  SECOND_FACTOR_RESET_SUBJECT,
  secondFactorResets,
  type Caller,
  type EmergencyAccessRow,
  type OfficerApprovalReturnReason,
  type OfficerApprovalState,
  type OrganisationEmergencyState,
  type OrganisationRow,
  type Store,
} from '@identlayer/core'
import { READ_ONLY_REFUSAL } from './account-store'
import { UseCaseError } from './usecases/_ctx'

export interface PlatformOrganisation {
  id: string
  name: string
  type: OrganisationRow['type']
  createdAt: string
  plan: string | null
  sectorPackIds: string[]
  members: number
  /** Members per role. Counts only, never names. */
  roles: Record<string, number>
  tradeLicenceNumber: string | null
  licensingAuthority: string | null
  jurisdictionKind: OrganisationRow['jurisdictionKind']
  approval: OfficerApprovalState
  emergency: OrganisationEmergencyState
  onboardingCompleted: boolean
}

/** One line of an organisation's platform history: what the platform team and sign-up did. Never party events. */
export interface PlatformEvent {
  id: string
  kind: string
  at: string
  actor: string
}

export interface OrganisationUsage {
  orgId: string
  name: string
  verifications: number
  screenings: number
}

export interface AccountSystemPort {
  /** Create a brokerage for a new sign-up. It has no members until addFirstOwner. */
  createOrganisation(input: { name: string; at: Date }): Promise<{ orgId: string }>
  /** Make the person who signed up the owner. Refused once the organisation has any member. */
  addFirstOwner(input: { orgId: string; userId: string; at: Date }): Promise<'added' | 'refused'>
  /** Every organisation, with its officer approval and emergency state. */
  platformOrganisations(): Promise<PlatformOrganisation[]>
  platformOrganisation(orgId: string): Promise<{ organisation: PlatformOrganisation; history: PlatformEvent[] } | null>
  /** The approval state of one organisation, read the way the platform reads it. */
  officerApproval(orgId: string): Promise<OfficerApprovalState | null>
  /**
   * Record the platform's check of an uploaded approval. Only the latest
   * upload, and only while it waits, can be checked: anything else is a
   * conflict and nothing is written.
   */
  recordOfficerApprovalCheck(input: { orgId: string; submissionId: string; outcome: 'approved' | 'returned'; reason: OfficerApprovalReturnReason | null; actorUserId: string; at: Date }): Promise<'recorded' | 'conflict' | 'not_found'>
  usageByOrganisation(period: { from: string; to: string }): Promise<OrganisationUsage[]>
  emergencyState(orgId: string): Promise<OrganisationEmergencyState>
  setEmergencyState(input: { orgId: string; state: OrganisationEmergencyState; actorUserId: string; at: Date; reasonHash: string }): Promise<'recorded' | 'not_found' | 'unchanged'>
  /**
   * A signed-in person asks for their own lost second factor to be reset. The
   * caller passes the person from their own session, never from a form. Only
   * records the request; another owner approves it (approveSecondFactorReset).
   */
  requestSecondFactorReset(input: { orgId: string; userId: string; at: Date }): Promise<'recorded' | 'waiting' | 'not_member'>
  /**
   * Every organisation the person holds a membership in, of any kind
   * (brokerage, managed service, developer, platform). A second factor belongs
   * to the person's account, not to one organisation, so a reset approved in
   * one reaches every other (approveSecondFactorReset reads this).
   */
  organisationsOfPerson(userId: string): Promise<string[]>
  /**
   * Write an emergency access grant (brief, section 5) for a platform admin,
   * on the bare store, where the store (and in supabase mode the database)
   * checks who, the reason and the limit, stamps the start and writes the
   * officer-only `emergency_access.granted` event to the organisation's chain.
   * The use-case passes the person from their own session, never from a form.
   */
  grantEmergencyAccess(input: { orgId: string; platformUserId: string; reason: string; expiresAt: Date }): Promise<{ result: 'granted'; grant: EmergencyAccessRow } | { result: 'not_found' } | { result: 'refused' }>
  /** Every grant, newest first, with the organisation's name. For the platform team's own list: who, where, why and until when. */
  emergencyGrants(): Promise<Array<EmergencyAccessRow & { orgName: string }>>
  /**
   * Record the plan an owner chose during onboarding (choosePlan, which has
   * checked the owner and the plan). Through the server, not the owner's own
   * store: the plan is what billing will charge for, so in supabase mode no
   * signed-in person holds a right to write it. Refused while the platform
   * team holds the organisation, as any write of a person is.
   */
  recordPlanChoice(input: { orgId: string; planId: string }): Promise<void>
}

/**
 * The refusal a person's own store gives while the platform team holds the
 * organisation (guardAccountRecords in ./account-store.ts), for the few
 * writes a use-case makes through the server on a person's behalf.
 */
export async function refuseUnlessActive(state: OrganisationEmergencyState): Promise<void> {
  if (state === 'active') return
  if (state === 'read_only') throw new UseCaseError('blocked', 'Read only', [READ_ONLY_REFUSAL])
  throw new UseCaseError('not_permitted', 'Not permitted')
}

const PLATFORM_KINDS = /^(organisation\.|officer_approval\.|membership\.added|onboarding\.|plan\.)/

/**
 * The id of a new organisation: a random uuid, never derived from the name.
 * A plain uuid because the Postgres store keys organisations by uuid; the
 * demo organisations' readable ids (org-demo-...) exist only in local mode.
 */
function newOrgId(): string {
  return crypto.randomUUID()
}

function slugFor(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'organisation'
}

export function createAccountSystem(store: Store, options: { organisationsOfPerson?: (userId: string) => Promise<string[]> } = {}): AccountSystemPort {
  /** Any confirmed member, to read the events every member may see. Platform events are never officer-only. */
  async function memberCaller(orgId: string): Promise<Caller | null> {
    const org = await store.organisations.get(orgId)
    if (org === null) return null
    const [member] = await store.memberships.list(orgId)
    if (member === undefined) return null
    return { userId: member.userId, orgId, role: member.role, orgType: org.type }
  }

  async function platformEvents(orgId: string) {
    const caller = await memberCaller(orgId)
    if (caller === null) return []
    return (await store.events.list(caller, orgId)).filter((event) => PLATFORM_KINDS.test(event.kind) && !event.officerOnly)
  }

  async function approvalOf(orgId: string, events?: Awaited<ReturnType<typeof platformEvents>>): Promise<OfficerApprovalState> {
    const rows = await store.officerApprovals.list(orgId)
    const list = events ?? (await platformEvents(orgId))
    const returns = list.flatMap((event) => {
      const reason = parseReturnEventKind(event.kind)
      return reason === null ? [] : [{ submissionId: event.subjectId, reason, at: event.at }]
    })
    return officerApprovalState(rows, returns)
  }

  async function describe(org: OrganisationRow): Promise<{ organisation: PlatformOrganisation; events: Awaited<ReturnType<typeof platformEvents>> }> {
    const members = await store.memberships.list(org.id)
    const roles: Record<string, number> = {}
    for (const member of members) roles[member.role] = (roles[member.role] ?? 0) + 1
    const events = await platformEvents(org.id)
    return {
      events,
      organisation: {
        id: org.id,
        name: org.name,
        type: org.type,
        createdAt: org.createdAt,
        plan: org.plan,
        sectorPackIds: [...org.sectorPackIds],
        members: members.length,
        roles,
        tradeLicenceNumber: org.tradeLicenceNumber,
        licensingAuthority: org.licensingAuthority,
        jurisdictionKind: org.jurisdictionKind,
        approval: await approvalOf(org.id, events),
        emergency: emergencyStateFrom(events.map((event) => event.kind)),
        onboardingCompleted: events.some((event) => event.kind === 'onboarding.completed'),
      },
    }
  }

  const event = (orgId: string, input: { subjectType: string; subjectId: string; kind: string; actor: string; summary: string; payload: unknown; at: Date }) =>
    store.events.append(orgId, {
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      kind: input.kind,
      actor: input.actor,
      summary: input.summary,
      payloadHash: hashCanonical(input.payload),
      at: input.at.toISOString(),
      officerOnly: false,
    })

  return {
    async requestSecondFactorReset({ orgId, userId, at }) {
      const members = await store.memberships.list(orgId)
      const own = members.find((member) => member.userId === userId)
      if (own === undefined) return 'not_member'
      /* Read the chain as an owner of the organisation, who sees every event of it. */
      const org = await store.organisations.get(orgId)
      const reader = members.find((member) => member.role === 'owner') ?? own
      if (org === null) return 'not_member'
      const events = await store.events.list({ userId: reader.userId, orgId, role: reader.role, orgType: org.type }, orgId, { subjectType: SECOND_FACTOR_RESET_SUBJECT })
      const existing = secondFactorResets(events, at).find((request) => request.membershipId === own.id)
      if (!mayRequestReset(existing)) return 'waiting'
      await event(orgId, { subjectType: SECOND_FACTOR_RESET_SUBJECT, subjectId: own.id, kind: SECOND_FACTOR_RESET_EVENT.requested, actor: userId, summary: 'Second factor reset requested', payload: { membershipId: own.id }, at })
      return 'recorded'
    },

    async recordPlanChoice({ orgId, planId }) {
      await refuseUnlessActive(emergencyStateFrom((await platformEvents(orgId)).map((item) => item.kind)))
      await store.organisations.update(orgId, { plan: planId })
    },

    async organisationsOfPerson(userId) {
      if (options.organisationsOfPerson !== undefined) return options.organisationsOfPerson(userId)
      const found: string[] = []
      for (const org of await store.organisations.list()) {
        if ((await store.memberships.list(org.id, { userId })).length > 0) found.push(org.id)
      }
      return found
    },

    async createOrganisation({ name, at }) {
      const id = newOrgId()
      await store.organisations.insert({
        id,
        type: 'brokerage',
        name: name.trim(),
        slug: slugFor(name),
        tradeLicenceNumber: null,
        licensingAuthority: null,
        jurisdictionKind: null,
        goamlOrgReference: null,
        branding: { logoPath: null, accentColour: null },
        sectorPackIds: [],
        plan: null,
      })
      await event(id, { subjectType: 'organisation', subjectId: id, kind: 'organisation.created', actor: 'system:sign_up', summary: 'Organisation created', payload: { type: 'brokerage' }, at })
      return { orgId: id }
    },

    async addFirstOwner({ orgId, userId, at }) {
      const org = await store.organisations.get(orgId)
      if (org === null || org.type !== 'brokerage' || (await store.memberships.list(orgId)).length > 0) return 'refused'
      const membership = await store.memberships.insert(orgId, { userId, role: 'owner', mfaRequired: true })
      await event(orgId, { subjectType: 'membership', subjectId: membership.id, kind: 'membership.added', actor: 'system:sign_up', summary: 'Member added', payload: { role: 'owner' }, at })
      return 'added'
    },

    async platformOrganisations() {
      const found: PlatformOrganisation[] = []
      for (const org of await store.organisations.list()) found.push((await describe(org)).organisation)
      return found.sort((a, b) => a.name.localeCompare(b.name))
    },

    async platformOrganisation(orgId) {
      const org = await store.organisations.get(orgId)
      if (org === null) return null
      const { organisation, events } = await describe(org)
      const history = events.map((item) => ({ id: `${item.subjectId}:${item.at}:${item.kind}`, kind: item.kind, at: item.at, actor: item.actor })).sort((a, b) => (a.at < b.at ? 1 : -1))
      return { organisation, history }
    },

    async officerApproval(orgId) {
      if ((await store.organisations.get(orgId)) === null) return null
      return approvalOf(orgId)
    },

    async recordOfficerApprovalCheck({ orgId, submissionId, outcome, reason, actorUserId, at }) {
      const org = await store.organisations.get(orgId)
      if (org === null) return 'not_found'
      const state = await approvalOf(orgId)
      if (state.submissionId !== submissionId) return state.submissionId === null ? 'not_found' : 'conflict'
      if (state.status !== 'submitted') return 'conflict'
      const submission = await store.officerApprovals.get(orgId, submissionId)
      if (submission === null) return 'not_found'
      if (outcome === 'approved') {
        const row = await store.officerApprovals.append(orgId, {
          id: approvedRowId(submissionId),
          userId: submission.userId,
          kind: submission.kind,
          outsourced: submission.outsourced,
          moetApprovalReference: submission.moetApprovalReference,
          documentPath: submission.documentPath,
          approvedAt: at.toISOString(),
        })
        await event(orgId, { subjectType: 'officer_approval', subjectId: submissionId, kind: OFFICER_APPROVAL_EVENT.approved, actor: actorUserId, summary: 'Officer approval document checked and accepted', payload: { rowId: row.id }, at })
        return 'recorded'
      }
      if (reason === null) return 'conflict'
      await event(orgId, { subjectType: 'officer_approval', subjectId: submissionId, kind: returnEventKind(reason), actor: actorUserId, summary: 'Officer approval document returned', payload: { reason }, at })
      return 'recorded'
    },

    async usageByOrganisation({ from, to }) {
      const usage: OrganisationUsage[] = []
      const inPeriod = (row: { createdAt: string }) => row.createdAt >= from && row.createdAt < to
      for (const org of await store.organisations.list()) {
        if (org.type !== 'brokerage') continue
        usage.push({
          orgId: org.id,
          name: org.name,
          verifications: (await store.verifications.list(org.id)).filter(inPeriod).length,
          screenings: (await store.screenings.list(org.id)).filter(inPeriod).length,
        })
      }
      return usage.sort((a, b) => a.name.localeCompare(b.name))
    },

    async emergencyState(orgId) {
      return emergencyStateFrom((await platformEvents(orgId)).map((item) => item.kind))
    },

    async grantEmergencyAccess({ orgId, platformUserId, reason, expiresAt }) {
      const org = await store.organisations.get(orgId)
      if (org === null || org.type === 'platform') return { result: 'not_found' as const }
      try {
        const grant = await store.emergencyAccess.append(orgId, { platformUserId, reason, grantedAt: '', expiresAt: expiresAt.toISOString() })
        return { result: 'granted' as const, grant }
      } catch (error) {
        if (error instanceof EmergencyAccessRefusedError) return { result: 'refused' as const }
        throw error
      }
    },
    async emergencyGrants() {
      const grants: Array<EmergencyAccessRow & { orgName: string }> = []
      for (const org of await store.organisations.list()) {
        if (org.type === 'platform') continue
        for (const grant of await store.emergencyAccess.list(org.id)) grants.push({ ...grant, orgName: org.name })
      }
      return grants.sort((a, b) => (a.grantedAt < b.grantedAt ? 1 : a.grantedAt > b.grantedAt ? -1 : 0))
    },
    async setEmergencyState({ orgId, state, actorUserId, at, reasonHash }) {
      const org = await store.organisations.get(orgId)
      if (org === null || org.type === 'platform') return 'not_found'
      const current = emergencyStateFrom((await platformEvents(orgId)).map((item) => item.kind))
      if (current === state) return 'unchanged'
      const summary = state === 'suspended' ? 'Organisation suspended by the platform team' : state === 'read_only' ? 'Organisation set to read only by the platform team' : 'Organisation reinstated by the platform team'
      await event(orgId, { subjectType: 'organisation', subjectId: orgId, kind: EMERGENCY_EVENT[state], actor: actorUserId, summary, payload: { state, reasonHash }, at })
      return 'recorded'
    },
  }
}
