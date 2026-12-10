/**
 * Resetting a lost second factor: the owner's half. The person who lost their
 * authenticator app asks from their own signed-in session
 * (requestSecondFactorResetAction, through system.requestSecondFactorReset);
 * another owner of the organisation, past their own second factor, approves
 * here; only then are the person's authenticator apps removed. The rules are
 * in core (second-factor-reset.ts); every step is an event in the chain.
 */
import {
  mayApproveReset,
  SECOND_FACTOR_RESET_EVENT,
  SECOND_FACTOR_RESET_SUBJECT,
  secondFactorResets,
  type ResetRequest,
  type Role,
} from '@identlayer/core'
import { z } from 'zod'
import { NotConfiguredError } from '../gateways/types'
import { emit, notPermitted, parse, requireUser, storeCaller, UseCaseError, type Ctx, type UserActor } from './_ctx'

function requireOwnerHere(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.orgId !== ctx.orgId || user.role !== 'owner') throw notPermitted()
  return user
}

export interface SecondFactorResetView {
  membershipId: string
  role: Role
  /** The person's name as the sign-in service holds it, when it can be read. */
  name: string | null
  requestedAt: string
  status: 'waiting' | 'approved'
  /** False for the owner's own request: someone else approves it. */
  mayApprove: boolean
  /**
   * False when the person also belongs to another organisation: no owner here
   * may approve it (belongsOnlyHere). The page says so without naming why.
   */
  approvableHere: boolean
}

/**
 * The authenticator app belongs to the person's account, not to this
 * organisation: removing it removes it everywhere they sign in. So an owner
 * here may only approve the reset of someone who belongs to no other
 * organisation. Otherwise one owner, with the person's password, could take
 * past the second factor someone who is an officer, an owner or platform
 * staff elsewhere, without anyone there agreeing. Open question 104.
 */
async function belongsOnlyHere(ctx: Ctx, userId: string): Promise<boolean> {
  const organisations = await ctx.system.organisationsOfPerson(userId)
  /* The person is a member here (openRequests checked it), so a lookup that does not find this organisation saw nothing: refuse. */
  return organisations.includes(ctx.orgId) && organisations.every((orgId) => orgId === ctx.orgId)
}

async function openRequests(ctx: Ctx): Promise<Array<ResetRequest & { role: Role }>> {
  const events = await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { subjectType: SECOND_FACTOR_RESET_SUBJECT })
  const members = await ctx.store.memberships.list(ctx.orgId)
  return secondFactorResets(events, ctx.now).flatMap((request) => {
    /* The request is the person's own: its subject is their membership, and its actor is them. */
    const member = members.find((row) => row.id === request.membershipId && row.userId === request.userId)
    return member === undefined || (request.status !== 'waiting' && request.status !== 'approved') ? [] : [{ ...request, role: member.role }]
  })
}

/** The requests waiting for an owner of this organisation. */
export async function secondFactorResetsForOwner(ctx: Ctx): Promise<{ requests: SecondFactorResetView[] }> {
  const user = requireOwnerHere(ctx)
  const views: SecondFactorResetView[] = []
  for (const request of await openRequests(ctx)) {
    const onlyHere = await belongsOnlyHere(ctx, request.userId)
    let name: string | null = null
    try {
      const found = (await ctx.gateways.accounts.get(request.userId))?.displayName ?? ''
      name = found.length > 0 ? found : null
    } catch {
      name = null
    }
    views.push({
      membershipId: request.membershipId,
      role: request.role,
      name,
      requestedAt: request.requestedAt,
      status: request.status === 'approved' ? 'approved' : 'waiting',
      mayApprove: request.userId !== user.userId && (request.status === 'waiting' || request.approvedBy === user.userId) && onlyHere,
      approvableHere: onlyHere,
    })
  }
  return { requests: views }
}

export const approveSecondFactorResetInput = z.object({ membershipId: z.string().min(1).max(200) })
export type ApproveSecondFactorResetInput = z.input<typeof approveSecondFactorResetInput>

/**
 * "Approve reset". `session.aal` is the approver's own session level, read
 * on the server from their session, never from the form.
 */
export async function approveSecondFactorReset(ctx: Ctx, input: ApproveSecondFactorResetInput, session: { aal: 'aal1' | 'aal2' }): Promise<{ reset: 'removed' | 'none' }> {
  const user = requireOwnerHere(ctx)
  const data = parse(approveSecondFactorResetInput, input)
  const request = (await openRequests(ctx)).find((item) => item.membershipId === data.membershipId)
  if (request === undefined) throw new UseCaseError('not_found', 'Not found')
  const verdict = mayApproveReset({ userId: user.userId, role: user.role, orgId: user.orgId, aal: session.aal }, { ...request, orgId: ctx.orgId })
  if (!verdict.ok) {
    if (verdict.reason === 'not_waiting') throw new UseCaseError('conflict', 'This request is no longer waiting')
    throw notPermitted()
  }
  if (!(await belongsOnlyHere(ctx, request.userId))) throw notPermitted()
  if (!verdict.resume) {
    await emit(ctx, { subjectType: SECOND_FACTOR_RESET_SUBJECT, subjectId: request.membershipId, kind: SECOND_FACTOR_RESET_EVENT.approved, summary: 'Second factor reset approved' })
  }
  let reset: 'removed' | 'none'
  try {
    reset = await ctx.gateways.accounts.resetSecondFactor(request.userId)
  } catch (error) {
    /* The approval stays on record; the same owner can finish it. */
    if (error instanceof NotConfiguredError) throw new UseCaseError('not_configured', 'Resetting a second factor is not available here')
    throw error
  }
  await emit(ctx, { subjectType: SECOND_FACTOR_RESET_SUBJECT, subjectId: request.membershipId, kind: SECOND_FACTOR_RESET_EVENT.done, summary: 'Second factor reset' })
  return { reset }
}
