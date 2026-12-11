import { roleMayDecide } from '@identlayer/core'
import { notPermitted, requireUser, type Ctx } from './_ctx'
import { queueForOfficer } from './queueForOfficer'

export interface DeskClient {
  orgId: string
  name: string
  namedAsOfficer: boolean
  /** The client's first sector pack, for its colour on the desk (sector pass). Null when it has none. */
  packId: string | null
  /** Items waiting in this client's queue. Null for someone who may not see the queue: the desk's owner or admin, or an officer who only assists. */
  waiting: number | null
  /** Of those, the ones that must be filed without delay or are due today or overdue. Null as above. */
  urgent: number | null
}

/**
 * The clients a managed-service officer is assigned to, each with the size of
 * its queue. Every client is read through the officer's own scoped store, so
 * a client they are not assigned to cannot appear.
 */
export async function clientsForDesk(ctx: Ctx): Promise<DeskClient[]> {
  const user = requireUser(ctx)
  if (user.orgType !== 'managed_service') throw notPermitted()
  const assignments = await ctx.store.managedAssignments.list(user.orgId, { userId: user.userId })
  const clients: DeskClient[] = []
  for (const assignment of assignments) {
    const org = await ctx.store.organisations.get(assignment.clientOrgId)
    if (org === null) continue
    /* The queue holds reports and matches, so only the client's named officer gets its size (the desk's client page opens it to them alone). */
    const queue = roleMayDecide(user.role) && assignment.namedAsOfficer ? await queueForOfficer({ ...ctx, orgId: org.id }) : null
    clients.push({
      orgId: org.id,
      name: org.name,
      namedAsOfficer: assignment.namedAsOfficer,
      packId: org.sectorPackIds[0] ?? null,
      waiting: queue === null ? null : queue.length,
      urgent:
        queue === null
          ? null
          : queue.filter((item) => item.deadline.kind === 'without_delay' || (item.deadline.kind === 'due' && item.deadline.businessDaysRemaining <= 0)).length,
    })
  }
  return clients.sort((a, b) => a.name.localeCompare(b.name))
}
