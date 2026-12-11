/**
 * Team invitations for brokerages and developers (open question 54, seats
 * 129 and 153). An owner or admin invites a person by email with a role; the
 * invitation is a record (core invitations.ts) with a hashed address and a
 * hashed single-use token, written through the system port with its event.
 * The token goes in the email as /invite/<token>. The person accepts it after
 * signing up or signing in with the same address: the membership of the
 * inviting organisation with the invited role, the invitation closed and the
 * events are one write (system.acceptInvitation). Wrong address, run out,
 * used and withdrawn are refused.
 *
 * Seats: the limit is read from the subscription on record (seatLimit in
 * core); the count and the insert are one locked step in the store or the
 * database, so two invitations at once never both take the last seat.
 */
import { randomBytes } from 'node:crypto'
import { currentSubscription, dubaiDate, invitationEmailHash, invitationTokenHash, INVITATION_TOKEN_PATTERN, seatLimit, type InvitationStatus } from '@identlayer/core'
import { z } from 'zod'
import billingWords from '../../messages/en/billing.json'
import workspace from '../../messages/en/workspace.json'
import { emailBranding } from '../email/branding'
import { memberInviteEmail, sendTemplated } from '../email/templates'
import type { AccountsGateway } from '../gateways/types'
import type { InvitableRole, TeamInvitation } from '../system-account'
import type { SystemPort } from '../system'
import { WORDS } from './_words'
import { notPermitted, organisation, parse, requireUser, UseCaseError, type Ctx, type UserActor } from './_ctx'
import { throughDoor, type PublicDoor } from './_door'
import { takeBackAccount } from './_undo'

/** A new single-use token: 32 random bytes as base64url (43 characters). */
export function newInvitationToken(): string {
  return randomBytes(32).toString('base64url')
}

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')

/** Who may invite and withdraw: the owner or an admin of the brokerage or developer they are signed in to. */
export function requireInviter(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if ((user.orgType !== 'brokerage' && user.orgType !== 'developer') || user.orgId !== ctx.orgId) throw notPermitted()
  if (user.role !== 'owner' && user.role !== 'admin') throw notPermitted()
  return user
}

/**
 * Send an invitation: the record and its event first (the seat is taken
 * there), then the email. If the email cannot be sent the invitation is
 * withdrawn again, so it holds no seat nobody can use.
 */
export async function sendInvitation(ctx: Ctx, input: { email: string; role: InvitableRole }): Promise<{ invitationId: string; expiresAt: string }> {
  const user = requireInviter(ctx)
  const subscription = currentSubscription(await ctx.gateways.billingRecords.list(ctx.orgId))
  const limit = seatLimit(subscription)
  if (limit === 0) throw new UseCaseError('blocked', WORDS.invitations.seatsTaken, [billingWords.errors.planEnded])
  const token = newInvitationToken()
  const made = await ctx.system.createInvitation({
    orgId: ctx.orgId,
    emailHash: invitationEmailHash(input.email),
    role: input.role,
    tokenHash: invitationTokenHash(token),
    invitedBy: user.userId,
    seatLimit: limit,
    at: ctx.now,
  })
  if (made.result !== 'created') {
    /* Only the owner appoints admins; a sender demoted at this moment sends nothing (maySendInvitation in core). */
    if (made.result === 'not_inviter') throw notPermitted()
    if (made.result === 'seats_full') throw new UseCaseError('blocked', WORDS.invitations.seatsTaken, [billingWords.errors.seatsFull])
    throw new UseCaseError('conflict', WORDS.invitations.alreadyInvited, ['email'])
  }
  await emailInvitation(ctx, { email: input.email, role: input.role, token, invitationId: made.invitationId, expiresAt: made.expiresAt, userId: user.userId })
  return { invitationId: made.invitationId, expiresAt: made.expiresAt }
}

/** The organisation's invitations for its owner and admins: role, state and dates. Nobody else sees them. */
export async function invitationsForTeam(ctx: Ctx): Promise<TeamInvitation[]> {
  requireInviter(ctx)
  return ctx.system.invitationsOf(ctx.orgId, ctx.now)
}

export const withdrawInvitationInput = z.object({ invitationId: z.string().min(1).max(200) })
export type WithdrawInvitationInput = z.input<typeof withdrawInvitationInput>

/** "Withdraw invitation": it can no longer be accepted and stops holding a seat. */
export async function withdrawInvitation(ctx: Ctx, input: WithdrawInvitationInput): Promise<{ withdrawn: true }> {
  const user = requireInviter(ctx)
  const data = parse(withdrawInvitationInput, input)
  const outcome = await ctx.system.withdrawInvitation({ orgId: ctx.orgId, invitationId: data.invitationId, actorUserId: user.userId, at: ctx.now })
  if (outcome === 'not_found') throw new UseCaseError('not_found', WORDS.invitations.notFound)
  if (outcome === 'not_pending') throw new UseCaseError('conflict', WORDS.invitations.noLongerWaiting)
  return { withdrawn: true }
}

export const resendInvitationInput = z.object({ invitationId: z.string().min(1).max(200), email: z.string().trim().pipe(z.email().max(254)) })
export type ResendInvitationInput = z.input<typeof resendInvitationInput>

/**
 * "Resend" (team polish pass): the owner or admin types the address again
 * (it is kept only as a hash, question 160), and a pending invitation gets a
 * new single-use token and a fresh lifetime. The old link stops working in
 * the same write (system.resendInvitation). Then one email to the new link,
 * keyed by the new invitation, so a retry of the same send is one message; a
 * second press finds the old invitation closed and sends nothing. If the
 * email cannot be sent the new invitation is withdrawn, as for a first send.
 * Whoever resends becomes its sender.
 */
export async function resendInvitation(ctx: Ctx, input: ResendInvitationInput): Promise<{ invitationId: string; expiresAt: string }> {
  const user = requireInviter(ctx)
  const data = parse(resendInvitationInput, input)
  const limit = seatLimit(currentSubscription(await ctx.gateways.billingRecords.list(ctx.orgId)))
  const token = newInvitationToken()
  const made = await ctx.system.resendInvitation({
    orgId: ctx.orgId,
    invitationId: data.invitationId,
    emailHash: invitationEmailHash(data.email),
    tokenHash: invitationTokenHash(token),
    actorUserId: user.userId,
    seatLimit: limit,
    at: ctx.now,
  })
  if (made.result === 'not_found') throw new UseCaseError('not_found', WORDS.invitations.notFound)
  if (made.result === 'not_pending') throw new UseCaseError('conflict', WORDS.invitations.noLongerWaiting)
  if (made.result === 'not_inviter') throw notPermitted()
  if (made.result === 'wrong_email') throw new UseCaseError('invalid_input', WORDS.invitations.wrongEmail, ['email'])
  if (made.result !== 'resent') throw new UseCaseError('blocked', WORDS.invitations.seatsTaken, [billingWords.errors.seatsFull])
  await emailInvitation(ctx, { email: data.email, role: made.role, token, invitationId: made.invitationId, expiresAt: made.expiresAt, userId: user.userId })
  return { invitationId: made.invitationId, expiresAt: made.expiresAt }
}

/** The invitation email, keyed by the invitation so one invitation is one message. If it cannot be sent the invitation is withdrawn, so it holds no seat nobody can use. */
async function emailInvitation(ctx: Ctx, input: { email: string; role: InvitableRole; token: string; invitationId: string; expiresAt: string; userId: string }): Promise<void> {
  try {
    const org = await organisation(ctx)
    const branding = await emailBranding({ system: ctx.system, storage: ctx.gateways.storage }, ctx.orgId)
    const values = { organisation: org.name, role: workspace.team.role[input.role], url: `${ctx.baseUrl}/invite/${input.token}`, date: dubaiDate(new Date(input.expiresAt)) }
    const email = memberInviteEmail({ organisation: org.name, branding, subject: fill(workspace.email.invite.subject, values), text: fill(workspace.email.invite.text, values), url: values.url })
    /* One email per invitation: a retry of the same send is one message. */
    await sendTemplated(ctx.gateways.email, { to: input.email, email, sentAt: ctx.now.toISOString(), idempotencyKey: `member-invite:${input.invitationId}` })
  } catch (error) {
    await ctx.system.withdrawInvitation({ orgId: ctx.orgId, invitationId: input.invitationId, actorUserId: input.userId, at: ctx.now }).catch(() => undefined)
    throw error
  }
}

/* Accepting ------------------------------------------------------------------ */

export interface InvitationView {
  organisation: string
  organisationKind: 'brokerage' | 'developer'
  role: InvitableRole
  state: InvitationStatus
}

export interface InvitationDeps {
  system: Pick<SystemPort, 'invitationForToken' | 'acceptInvitation' | 'atomically' | 'recordOperatorTask' | 'organisationsOfPerson' | 'organisationType'>
  accounts: AccountsGateway
  now: Date
}

/**
 * The invitation door's rate limits (brief 16: "rate limits on public
 * links"; the numbers are ours, question 155): the page and its two actions
 * count one try each before the token is looked up, so a limited try learns
 * nothing about the token, not even whether it is well formed.
 */
export interface InvitationDoor {
  door: PublicDoor
}

/** The words a limited try is refused with in the actions. The page maps `rate_limited` to its own copy. */
export function invitationRateLimited(): UseCaseError {
  return new UseCaseError('blocked', WORDS.invitations.cannotAccept, ['rate_limited'])
}

/**
 * Proof that one try was counted at the invitation door and allowed, as
 * walkthroughDoor's pass is for the walkthrough forms. Every way in to an
 * acceptance (acceptInvitation, acceptInvitationBySignUp and the supabase
 * signUpWithInvitation) needs one and spends it, so no caller skips the
 * limit (doors pass, 11 December 2026; brief 16: "rate limits on public links").
 */
export interface InvitationPass {
  readonly counted: true
}
const issuedPasses = new WeakSet<InvitationPass>()

/**
 * Spend a pass from the invitation door, or refuse with not_permitted: a
 * pass is used once, by an acceptance or a refusal alike, so one counted try
 * cannot be repeated against other tokens.
 */
export function spendInvitationPass(pass: InvitationPass): void {
  if (!issuedPasses.delete(pass)) throw notPermitted()
}

/**
 * Count one try at the invitation door from an action, and give the pass the
 * acceptance needs; refused with `rate_limited` and nothing looked up when
 * over the limit.
 */
export async function refuseUnlessThroughInvitationDoor(deps: InvitationDoor): Promise<InvitationPass> {
  if (!(await throughDoor(deps.door))) throw invitationRateLimited()
  const pass: InvitationPass = Object.freeze({ counted: true as const })
  issuedPasses.add(pass)
  return pass
}

/**
 * What the invitation page shows for a token: nothing for a token that is
 * malformed or names no invitation, and `rate_limited`, the same for every
 * token, when the door's limit is reached.
 */
export async function invitationView(deps: Pick<InvitationDeps, 'system' | 'now'> & InvitationDoor, token: string): Promise<InvitationView | 'rate_limited' | null> {
  if (!(await throughDoor(deps.door))) return 'rate_limited'
  if (!INVITATION_TOKEN_PATTERN.test(token)) return null
  const found = await deps.system.invitationForToken(invitationTokenHash(token), deps.now)
  if (found === null || (found.orgType !== 'brokerage' && found.orgType !== 'developer')) return null
  return { organisation: found.orgName, organisationKind: found.orgType, role: found.role, state: found.state }
}

/** A refusal in words the invitation page maps to its own copy. */
function refused(result: string): UseCaseError {
  if (result === 'not_found') return new UseCaseError('not_found', WORDS.invitations.invitationNotFound)
  if (result === 'already_member') return new UseCaseError('conflict', WORDS.invitations.alreadyMember, ['already_member'])
  return new UseCaseError('blocked', WORDS.invitations.cannotAccept, [result])
}

/**
 * A signed-in person accepts, with a pass from the invitation door
 * (refuseUnlessThroughInvitationDoor), which it spends first. Their address
 * comes from their account (the sign-in service, or the account on this
 * computer), never from the form.
 */
export async function acceptInvitation(deps: InvitationDeps, pass: InvitationPass, input: { token: string; userId: string; email: string | null }): Promise<{ orgId: string; role: InvitableRole }> {
  /* Nothing is accepted without a try counted at the door, and each pass is spent once, even by a refusal. */
  spendInvitationPass(pass)
  return acceptWithSpentPass(deps, input)
}

/** The acceptance itself, for the callers here that have already spent a pass. */
async function acceptWithSpentPass(deps: Pick<InvitationDeps, 'system' | 'now'>, input: { token: string; userId: string; email: string | null }): Promise<{ orgId: string; role: InvitableRole }> {
  if (!INVITATION_TOKEN_PATTERN.test(input.token)) throw refused('not_found')
  if (input.email === null) throw refused('wrong_email')
  const outcome = await deps.system.acceptInvitation({ tokenHash: invitationTokenHash(input.token), userId: input.userId, emailHash: invitationEmailHash(input.email), at: deps.now })
  if (outcome.result !== 'accepted') throw refused(outcome.result)
  return { orgId: outcome.orgId, role: outcome.role }
}

/**
 * The start of a sign-up from an invitation, for the supabase sign-up
 * (auth/sign-up.ts), which makes its account outside this file: spends the
 * door's pass first, then reads the invitation, and gives back the one
 * acceptance that pass allows. Nothing else here accepts without a pass.
 */
export async function openInvitationSignUp(
  deps: Pick<InvitationDeps, 'system' | 'now'>,
  pass: InvitationPass,
  token: string,
): Promise<{ found: Awaited<ReturnType<SystemPort['invitationForToken']>>; accept: (person: { userId: string; email: string }) => Promise<{ orgId: string; role: InvitableRole }> }> {
  spendInvitationPass(pass)
  const found = INVITATION_TOKEN_PATTERN.test(token) ? await deps.system.invitationForToken(invitationTokenHash(token), deps.now) : null
  let used = false
  return {
    found,
    accept: async (person) => {
      if (used) throw notPermitted()
      used = true
      return acceptWithSpentPass(deps, { token, userId: person.userId, email: person.email })
    },
  }
}

export const acceptBySignUpInput = z.object({
  token: z.string().regex(INVITATION_TOKEN_PATTERN),
  name: z.string().trim().min(2).max(120),
  email: z.email().max(254),
})
export type AcceptBySignUpInput = z.input<typeof acceptBySignUpInput>

/**
 * Local mode: a new person signs up from the invitation, with a pass from
 * the invitation door. Their account on
 * this computer is made for the inviting organisation, then the invitation
 * is accepted; if that is refused the account is taken back.
 */
export async function acceptInvitationBySignUp(deps: InvitationDeps, pass: InvitationPass, input: AcceptBySignUpInput): Promise<{ userId: string; orgId: string; role: InvitableRole }> {
  /* Spent before anything is read or made, so a refused try cannot be repeated on the same pass. */
  spendInvitationPass(pass)
  const data = parse(acceptBySignUpInput, input)
  if (deps.accounts.mode !== 'local') throw new UseCaseError('not_configured', WORDS.invitations.signUpNotConfigured)
  const tokenHash = invitationTokenHash(data.token)
  const found = await deps.system.invitationForToken(tokenHash, deps.now)
  if (found === null) throw refused('not_found')
  if (found.state !== 'pending') throw refused(found.state === 'accepted' ? 'used' : found.state)
  /* A held organisation takes no new member: refused before any account is made. */
  if (!found.available) throw refused('unavailable')
  if ((await deps.accounts.findByEmail(data.email)) !== null) {
    throw new UseCaseError('conflict', WORDS.invitations.accountExists, ['email'])
  }
  const account = await deps.accounts.create({ orgId: found.orgId, displayName: data.name, email: data.email })
  try {
    const accepted = await acceptWithSpentPass(deps, { token: data.token, userId: account.userId, email: data.email })
    return { userId: account.userId, ...accepted }
  } catch (error) {
    await takeBackAccount({ accounts: deps.accounts, system: deps.system }, { userId: account.userId, orgId: null, at: deps.now })
    throw error
  }
}
