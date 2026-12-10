/**
 * Taking back what a failed multi-step write left behind (integrity pass, 10
 * December 2026).
 *
 * The store steps of such a write run in one transaction
 * (ctx.system.atomically: the database's in supabase mode, the local store's
 * in local mode), so a failure leaves nothing in the store. The sign-in
 * service (an invitation, a sign-up) cannot be in that transaction. So after
 * a failure the use-case looks at what is on record and takes back what
 * should not be there (and, where no transaction is given, a membership
 * left behind). Each removal is tried UNDO_ATTEMPTS times; one that still
 * fails is recorded for the platform team (ctx.system.recordOperatorTask) and
 * logged, never dropped.
 *
 * A person is taken out of the sign-in service only when they belong to no
 * organisation at all: never someone who belongs somewhere.
 */
import type { AccountsGateway } from '../gateways/types'
import type { SystemPort } from '../system'
import type { Ctx } from './_ctx'

/** How many times a removal is tried before it goes to the operator queue. Our own setting. */
export const UNDO_ATTEMPTS = 3
/** The wait before the second try, doubled before each one after. Our own setting. */
export const UNDO_FIRST_WAIT_MS = 50

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** True when `step` succeeded within UNDO_ATTEMPTS tries. */
export async function tryAgain(step: () => Promise<unknown>): Promise<boolean> {
  for (let attempt = 1; attempt <= UNDO_ATTEMPTS; attempt += 1) {
    try {
      await step()
      return true
    } catch {
      if (attempt < UNDO_ATTEMPTS) await wait(UNDO_FIRST_WAIT_MS * 2 ** (attempt - 1))
    }
  }
  return false
}

export type UndoSystem = Pick<SystemPort, 'recordOperatorTask' | 'organisationsOfPerson'>

/** Record a clean-up for the platform team. If even that fails, the server log is all that is left. */
async function recordTask(system: Pick<SystemPort, 'recordOperatorTask'>, input: Parameters<SystemPort['recordOperatorTask']>[0]): Promise<void> {
  await system.recordOperatorTask(input).catch((error: unknown) => {
    console.error(`[operator task] ${input.kind} could not be recorded`, { orgId: input.orgId, userId: input.userId, error: error instanceof Error ? error.name : 'error' })
  })
}

/**
 * Take a person this request created back out of the sign-in service, after
 * the step that should have given them an organisation failed. Kept when they
 * belong to any organisation. Tried again on failure, then recorded.
 */
export async function takeBackAccount(
  deps: { accounts: Pick<AccountsGateway, 'remove'>; system: UndoSystem },
  input: { userId: string; orgId: string | null; at: Date },
): Promise<'removed' | 'kept' | 'recorded'> {
  const belongs = await deps.system.organisationsOfPerson(input.userId).catch(() => null)
  if (belongs !== null && belongs.length > 0) return 'kept'
  if (belongs !== null && (await tryAgain(() => deps.accounts.remove(input.userId)))) return 'removed'
  /* When the person's organisations could not be read, the removal was not tried: it might have removed someone who belongs somewhere. */
  await recordTask(deps.system, { kind: 'remove_account', orgId: input.orgId, userId: input.userId, at: input.at, tries: belongs === null ? 0 : UNDO_ATTEMPTS })
  return 'recorded'
}

/**
 * After naming a new officer failed: a person with no approval on record in
 * this organisation must not stay its officer. Their membership is taken out,
 * then their account. When the record cannot be read, or the membership
 * cannot be taken out, both go to the operator queue and the account is left
 * for them: removing it would leave a membership with nobody behind it.
 */
export async function settleInvitedOfficer(ctx: Ctx, userId: string): Promise<void> {
  const at = ctx.now
  const approvals = await ctx.store.officerApprovals.list(ctx.orgId, { userId }).catch(() => null)
  if (approvals !== null && approvals.length > 0) return
  const memberships = approvals === null ? null : await ctx.store.memberships.list(ctx.orgId, { userId }).catch(() => null)
  let left = memberships === null
  for (const row of memberships ?? []) {
    if (!(await tryAgain(() => ctx.store.memberships.remove(ctx.orgId, row.id)))) left = true
  }
  if (left) {
    /* No tries when the record could not be read; the account is left untried while its membership stands. */
    await recordTask(ctx.system, { kind: 'remove_membership', orgId: ctx.orgId, userId, at, tries: memberships === null ? 0 : UNDO_ATTEMPTS })
    await recordTask(ctx.system, { kind: 'remove_account', orgId: ctx.orgId, userId, at, tries: 0 })
    return
  }
  await takeBackAccount({ accounts: ctx.gateways.accounts, system: ctx.system }, { userId, orgId: ctx.orgId, at })
}
