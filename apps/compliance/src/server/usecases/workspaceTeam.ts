/**
 * The brokerage's team and settings, as the workspace shows them.
 *
 * Everyone in the brokerage may read who is on the team and who the named
 * compliance officer is. Only an owner or admin may invite, change a role or
 * change the link pages' branding; the scoped store refuses anyone else
 * again. The officer and deputy roles are not given out here: naming an
 * officer goes with an approval (open question logged as "Naming the
 * compliance officer from the workspace").
 */
import { currentOfficerApprovals, dubaiDate, getSectorPack, sha256Hex, type MembershipRow, type Role, type SectorPackId } from '@identlayer/core'
import { z } from 'zod'
import workspace from '../../messages/en/workspace.json'
import { memberInviteEmail, sendTemplated } from '../email/templates'
import { demoDisplayName } from '../personas'
import { requireSeatForInvite } from './billingAccount'
import { emit, notPermitted, organisation, parse, requireUser, requireWriter, UseCaseError, type Ctx, type UserActor } from './_ctx'

/* Who may manage ----------------------------------------------------------- */

function requireTeamAdmin(ctx: Ctx): UserActor {
  const user = requireWriter(ctx)
  if (user.orgType !== 'brokerage' || user.orgId !== ctx.orgId) throw notPermitted()
  if (user.role !== 'owner' && user.role !== 'admin') throw notPermitted()
  return user
}

function managesTeam(ctx: Ctx): boolean {
  const actor = ctx.caller
  return actor.kind === 'user' && actor.orgType === 'brokerage' && actor.orgId === ctx.orgId && (actor.role === 'owner' || actor.role === 'admin')
}

/** Roles an owner or admin may give from the workspace. Officer roles need an approval, and there is one owner. */
export const ASSIGNABLE_ROLES = ['admin', 'agent', 'viewer'] as const satisfies readonly Role[]
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number]

/* Team -------------------------------------------------------------------- */

export interface TeamMember {
  membershipId: string
  userId: string
  /** Null when no name is known in this data mode. */
  name: string | null
  role: Role
  isYou: boolean
  /** True when an owner or admin may change this person's role here. */
  roleChangeable: boolean
  joinedAt: string
}

export interface NamedOfficer {
  name: string | null
  kind: 'officer' | 'deputy'
  /** True when the officer works for a managed compliance service. */
  outsourced: boolean
  approvedAt: string | null
}

export interface TeamView {
  members: TeamMember[]
  officers: NamedOfficer[]
  invitations: Array<{ id: string; role: AssignableRole; sentAt: string }>
  canManage: boolean
}

function changeable(row: MembershipRow, you: string): boolean {
  return row.userId !== you && (ASSIGNABLE_ROLES as readonly string[]).includes(row.role)
}

const ROLE_ORDER: readonly Role[] = ['owner', 'officer', 'deputy_officer', 'admin', 'agent', 'viewer']

/** The brokerage's members and roles, and the officers named for it. */
/**
 * The names of the people on the team: a demo persona's own name, otherwise
 * the name the accounts gateway holds for them (in supabase mode Supabase
 * Auth's, read on the server). Only for people of this organisation, whom the
 * caller already sees by membership. A gateway that cannot answer names
 * nobody, and the page says "Name not on file".
 */
async function namesOf(ctx: Ctx, userIds: readonly string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  for (const userId of new Set(userIds)) {
    const demo = demoDisplayName(userId)
    if (demo !== null) {
      names.set(userId, demo)
      continue
    }
    try {
      const found = (await ctx.gateways.accounts.get(userId))?.displayName.trim() ?? ''
      if (found.length > 0) names.set(userId, found)
    } catch {
      /* Not configured or unreachable: no name. */
    }
  }
  return names
}

export async function teamForOrg(ctx: Ctx): Promise<TeamView> {
  const user = requireUser(ctx)
  if (user.orgType !== 'brokerage') throw notPermitted()
  const rows = await ctx.store.memberships.list(ctx.orgId)
  const approvals = currentOfficerApprovals(await ctx.store.officerApprovals.list(ctx.orgId))
  const names = await namesOf(ctx, [...rows.map((row) => row.userId), ...approvals.map((row) => row.userId)])
  const members = [...rows]
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || (a.createdAt < b.createdAt ? -1 : 1))
    .map((row) => ({
      membershipId: row.id,
      userId: row.userId,
      name: names.get(row.userId) ?? null,
      role: row.role,
      isYou: row.userId === user.userId,
      roleChangeable: managesTeam(ctx) && changeable(row, user.userId),
      joinedAt: row.createdAt,
    }))
  /* One card per kind: an upload and the platform's acceptance of it are one officer (currentOfficerApprovals in core). */
  const officers = approvals.map((row) => ({ name: names.get(row.userId) ?? null, kind: row.kind, outsourced: row.outsourced, approvedAt: row.approvedAt }))
  const invitations: TeamView['invitations'] = []
  if (managesTeam(ctx)) {
    const seen = new Set<string>()
    for (const event of await ctx.store.events.list(user, ctx.orgId, { kind: 'member.invited' })) {
      const role = ASSIGNABLE_ROLES.find((item) => event.summary.endsWith(`: ${item}`))
      /* One email sent twice (the same provider message, from its idempotency key) is one invitation. */
      if (event.subjectType === 'invitation') {
        if (seen.has(event.subjectId)) continue
        seen.add(event.subjectId)
      }
      if (role) invitations.push({ id: `${event.subjectId}:${event.at}`, role, sentAt: event.at })
    }
    invitations.sort((a, b) => (a.sentAt < b.sentAt ? 1 : -1))
  }
  return { members, officers, invitations, canManage: managesTeam(ctx) }
}

export const inviteMemberInput = z.object({
  email: z.email().max(254),
  role: z.enum(ASSIGNABLE_ROLES),
})
export type InviteMemberInput = z.input<typeof inviteMemberInput>

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')

/**
 * The idempotency key of a team invitation: the organisation and a hash of
 * the address, the role and the Dubai date, so a second click (or a retry)
 * the same day is one email, and the same person can be invited again on
 * another day. The address itself is never in the key.
 */
export function invitationKey(orgId: string, email: string, role: AssignableRole, now: Date): string {
  return `member-invite:${orgId}:${sha256Hex(`${orgId}\n${email.trim().toLowerCase()}\n${role}\n${dubaiDate(now)}`).slice(0, 40)}`
}

/**
 * The subject of a `member.invited` event: a uuid-shaped id made from the
 * organisation and the provider's message id (events take a uuid subject).
 * The same email, replayed by its idempotency key, has the same message id
 * and so the same subject.
 */
export function invitationSubject(orgId: string, messageId: string): string {
  const hex = sha256Hex(`invitation\n${orgId}\n${messageId}`)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/**
 * Invite someone to the brokerage by email. The membership itself is made
 * when they sign up (the Supabase seam). Here the email is sent (plain text
 * and the brand HTML, with an idempotency key) and the invitation is on
 * record, without the address: events carry no personal data. The event's
 * subject is an id made from the provider's message id (invitationSubject),
 * so one email sent twice counts as one waiting invitation (seatsUsed in
 * billingAccount.ts) and is listed once.
 */
export async function inviteMember(ctx: Ctx, input: InviteMemberInput): Promise<{ sent: true }> {
  requireTeamAdmin(ctx)
  const data = parse(inviteMemberInput, input)
  /* Seats come from the subscription's quantity, members and waiting invitations: refused when every seat is taken (billingAccount.ts). */
  await requireSeatForInvite(ctx)
  const org = await organisation(ctx)
  const branding = await ctx.system.publicOrganisation(ctx.orgId)
  const values = { organisation: org.name, role: workspace.team.role[data.role], url: `${ctx.baseUrl}/sign-up` }
  const email = memberInviteEmail({ organisation: org.name, accent: branding?.accentColour ?? null, subject: fill(workspace.email.invite.subject, values), text: fill(workspace.email.invite.text, values), url: values.url })
  const sent = await sendTemplated(ctx.gateways.email, { to: data.email, email, sentAt: ctx.now.toISOString(), idempotencyKey: invitationKey(ctx.orgId, data.email, data.role, ctx.now) })
  await emit(ctx, { subjectType: 'invitation', subjectId: invitationSubject(ctx.orgId, sent.id), kind: 'member.invited', summary: `Invitation sent: ${data.role}`, payload: { role: data.role } })
  return { sent: true }
}

export const changeRoleInput = z.object({
  membershipId: z.string().min(1).max(200),
  role: z.enum(ASSIGNABLE_ROLES),
})
export type ChangeRoleInput = z.input<typeof changeRoleInput>

/** Change a member's role between admin, agent and viewer. Not your own, not the owner's, not an officer's. */
export async function changeRole(ctx: Ctx, input: ChangeRoleInput): Promise<{ role: AssignableRole }> {
  const user = requireTeamAdmin(ctx)
  const data = parse(changeRoleInput, input)
  const row = await ctx.store.memberships.get(ctx.orgId, data.membershipId)
  if (row === null) throw new UseCaseError('not_found', 'Not found')
  if (!changeable(row, user.userId)) throw notPermitted()
  if (row.role === data.role) return { role: data.role }
  /* The new role and its event are one write. */
  await ctx.system.atomically(async () => {
    await ctx.store.memberships.update(ctx.orgId, row.id, { role: data.role })
    await emit(ctx, { subjectType: 'membership', subjectId: row.id, kind: 'membership.role_changed', summary: `Role changed: ${data.role}`, payload: { from: row.role, to: data.role } })
  })
  return { role: data.role }
}

/* Settings ---------------------------------------------------------------- */

export interface OrganisationSettings {
  name: string
  tradeLicenceNumber: string | null
  licensingAuthority: string | null
  jurisdictionKind: 'mainland' | 'commercial_free_zone' | null
  packs: Array<{ id: string; version: string | null; supervisor: string | null; built: boolean }>
  accentColour: string | null
  canManage: boolean
}

/** Organisation details, licence, sector pack and link-page branding. Nothing about the officer's filing setup. */
export async function organisationSettings(ctx: Ctx): Promise<OrganisationSettings> {
  const user = requireUser(ctx)
  if (user.orgType !== 'brokerage') throw notPermitted()
  const org = await organisation(ctx)
  return {
    name: org.name,
    tradeLicenceNumber: org.tradeLicenceNumber,
    licensingAuthority: org.licensingAuthority,
    jurisdictionKind: org.jurisdictionKind,
    packs: org.sectorPackIds.map((id) => {
      const pack = getSectorPack(id as SectorPackId)
      return { id, version: pack?.version ?? null, supervisor: pack?.supervisor?.name ?? null, built: pack?.status === 'built' }
    }),
    accentColour: org.branding.accentColour ?? null,
    canManage: managesTeam(ctx),
  }
}

export const updateBrandingInput = z.object({
  /** A hex colour such as #0A6B5E (the hash is optional), or null for the product default. */
  accentColour: z
    .string()
    .trim()
    .regex(/^#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
    .nullable(),
})
export type UpdateBrandingInput = z.input<typeof updateBrandingInput>

/** Set the accent colour of the link pages. The link page falls back to cobalt when white text on it fails contrast. */
export async function updateBranding(ctx: Ctx, input: UpdateBrandingInput): Promise<{ accentColour: string | null }> {
  requireTeamAdmin(ctx)
  const data = parse(updateBrandingInput, input)
  const accentColour = data.accentColour === null ? null : `#${data.accentColour.replace(/^#/, '').toUpperCase()}`
  /* The colour and its event are one write, the row read inside it so a logo saved at the same moment is kept. */
  await ctx.system.atomically(async () => {
    /* Supabase mode: the row is held until this write commits (hardening). */
    await ctx.system.lockOrganisation(ctx.orgId)
    const org = await organisation(ctx)
    await ctx.store.organisations.update(ctx.orgId, { branding: { ...org.branding, accentColour } })
    await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'organisation.branding_changed', summary: 'Link page colour changed', payload: { accentColour } })
  })
  return { accentColour }
}
