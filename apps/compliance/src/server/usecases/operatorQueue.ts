/**
 * The operator queue (/admin/operator): the clean-ups a use-case could not
 * finish after a failed step (_undo.ts), recorded on the platform's own chain
 * as `operator.remove_account` and `operator.remove_membership`. Platform
 * owners and admins see each task, how many times the app tried it, and
 * record it as done once they have done it by hand.
 *
 * Done is append-only: a new `operator.task_done` event naming the task,
 * never a change to the task's own event. Who works the queue, and whether
 * anyone is told of a new task, is open question 114.
 *
 * A task names a person by id. The page adds their display name (from the
 * accounts gateway, else a demo persona's) and the organisations they still
 * belong to, by name: the operator needs both to act, and nothing else of
 * the person is read.
 */
import { z } from 'zod'
import { demoDisplayName } from '../personas'
import type { OperatorTaskKind } from '../system-account'
import { notFound, parse, UseCaseError, type Ctx } from './_ctx'
import { requirePlatformStaff } from './platformAdmin'

export interface OperatorQueueItem {
  id: string
  kind: OperatorTaskKind
  userId: string
  /** The person's display name when the accounts gateway or the demo personas know it. */
  name: string | null
  at: string
  tries: number | null
  /** For a membership task: the organisations where the person is officer with no approval on record, by name, the ones to take them out of. Null for an account task, or when they could not be read. */
  withoutApproval: string[] | null
  /** The organisations the person belongs to now, by name. Null when they could not be read. */
  organisations: string[] | null
  done: { at: string; actor: string; actorName: string | null } | null
}

async function displayName(ctx: Ctx, userId: string): Promise<string | null> {
  let name = ''
  if (ctx.gateways.accounts.mode !== 'not_configured') {
    try {
      name = (await ctx.gateways.accounts.get(userId))?.displayName ?? ''
    } catch {
      /* A name is only shown; the task reads the same without it. */
      name = ''
    }
  }
  return name.length > 0 ? name : demoDisplayName(userId)
}

/** Every task, those still waiting first (oldest first), then those done (most recently done first). */
export async function operatorQueueForPlatform(ctx: Ctx): Promise<OperatorQueueItem[]> {
  requirePlatformStaff(ctx)
  const tasks = await ctx.system.operatorTasks()
  if (tasks.length === 0) return []
  const orgNames = new Map((await ctx.system.platformOrganisations()).map((org) => [org.id, org.name]))
  const items: OperatorQueueItem[] = []
  for (const task of tasks) {
    const orgIds = await ctx.system.organisationsOfPerson(task.userId).catch(() => null)
    items.push({
      id: task.id,
      kind: task.kind,
      userId: task.userId,
      name: await displayName(ctx, task.userId),
      at: task.at,
      tries: task.tries,
      withoutApproval:
        task.kind !== 'remove_membership' ? null : ((await ctx.system.officerWithoutApproval(task.userId))?.map((orgId) => orgNames.get(orgId) ?? orgId) ?? null),
      organisations: orgIds === null ? null : orgIds.map((orgId) => orgNames.get(orgId) ?? orgId),
      done: task.done === null ? null : { ...task.done, actorName: await displayName(ctx, task.done.actor) },
    })
  }
  const waiting = items.filter((item) => item.done === null)
  const done = items.filter((item) => item.done !== null).sort((a, b) => ((a.done?.at ?? '') < (b.done?.at ?? '') ? 1 : -1))
  return [...waiting, ...done]
}

export const markOperatorTaskDoneInput = z.object({ taskId: z.string().min(1).max(300) })

/**
 * Record a task as done. The operator is taken from the session. A task
 * already recorded as done is a conflict and nothing is written.
 */
export async function markOperatorTaskDone(ctx: Ctx, input: z.input<typeof markOperatorTaskDoneInput>): Promise<{ taskId: string }> {
  const user = requirePlatformStaff(ctx)
  const data = parse(markOperatorTaskDoneInput, input)
  const result = await ctx.system.recordOperatorTaskDone({ taskId: data.taskId, actorUserId: user.userId, at: ctx.now })
  if (result === 'not_found') throw notFound()
  if (result === 'conflict') throw new UseCaseError('conflict', 'This task is already recorded as done')
  return { taskId: data.taskId }
}
