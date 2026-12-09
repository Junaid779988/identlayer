import { notPermitted, requireUser, type Ctx } from './_ctx'
import { queueForOfficer } from './queueForOfficer'

export interface DeskClient {
  orgId: string
  name: string
  namedAsOfficer: boolean
  /** Items waiting in this client's queue. */
  waiting: number
  /** Of those, the ones that must be filed without delay or are due today or overdue. */
  urgent: number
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
    const queue = await queueForOfficer({ ...ctx, orgId: org.id })
    clients.push({
      orgId: org.id,
      name: org.name,
      namedAsOfficer: assignment.namedAsOfficer,
      waiting: queue.length,
      urgent: queue.filter((item) => item.deadline.kind === 'without_delay' || (item.deadline.kind === 'due' && item.deadline.businessDaysRemaining <= 0)).length,
    })
  }
  return clients.sort((a, b) => a.name.localeCompare(b.name))
}
