/**
 * The managed service desk (M9 basics): the cross-client queue, one client's
 * page, and hand-off notes between the desk's officers.
 *
 * A client's queue opens only to a managed officer the client names as its
 * officer. An officer who is only assigned sees the client and the notes,
 * and the queue stays closed to them here. The desk's owner and admin see
 * neither queue nor notes: both are officer material.
 *
 * Hand-off notes live on the desk's own record as officer-only events about
 * the client, so a client's people never see them and every note is
 * append-only. Notes are about the work, not the people in it: the form asks
 * for no names.
 */
import { roleMayDecide } from '@identlayer/core'
import { z } from 'zod'
import { demoDisplayName } from '../personas'
import { emit, notFound, notPermitted, parse, requireUser, storeCaller, type Ctx, type UserActor } from './_ctx'
import { officerApprovalForOrg } from './officerApproval'
import { orderDeskQueue } from './deskConsole'
import { queueForOfficer, type QueueItem } from './queueForOfficer'

function requireDeskOfficer(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.orgType !== 'managed_service' || !roleMayDecide(user.role)) throw notPermitted()
  return user
}

async function assignmentFor(ctx: Ctx, user: UserActor, clientOrgId: string) {
  const [assignment] = await ctx.store.managedAssignments.list(user.orgId, { clientOrgId, userId: user.userId })
  return assignment ?? null
}

export interface DeskQueueItem {
  clientOrgId: string
  clientName: string
  /** The client's sector pack (its first), so the queue names the item's record in that sector's words: a sale or an engagement, never a deal (stale review). */
  clientPackId: string | null
  item: QueueItem
}

/**
 * Every item waiting at the clients this officer is the named officer (or
 * approved deputy) for, ordered by deadline: without delay first, then by due
 * date, then items whose deadline the sector pack does not confirm. Clients
 * they only assist at are counted, never listed.
 */
export async function deskQueue(ctx: Ctx): Promise<{ items: DeskQueueItem[]; clientsNamed: number; clientsAssisted: number }> {
  const user = requireDeskOfficer(ctx)
  const assignments = await ctx.store.managedAssignments.list(user.orgId, { userId: user.userId })
  const items: DeskQueueItem[] = []
  let clientsNamed = 0
  for (const assignment of assignments) {
    if (!assignment.namedAsOfficer) continue
    const org = await ctx.store.organisations.get(assignment.clientOrgId)
    if (org === null) continue
    clientsNamed += 1
    for (const item of await queueForOfficer({ ...ctx, orgId: org.id })) items.push({ clientOrgId: org.id, clientName: org.name, clientPackId: org.sectorPackIds[0] ?? null, item })
  }
  return { items: orderDeskQueue(items), clientsNamed, clientsAssisted: assignments.length - clientsNamed }
}

export const deskClientInput = z.object({ orgId: z.string().min(1).max(120) })

export interface HandoffNote {
  id: string
  note: string
  authorName: string | null
  isYou: boolean
  at: string
}

/** One client as the desk sees it. The queue is null unless this officer is the client's named officer. */
export async function deskClient(ctx: Ctx, input: z.input<typeof deskClientInput>) {
  const user = requireDeskOfficer(ctx)
  const data = parse(deskClientInput, input)
  const assignment = await assignmentFor(ctx, user, data.orgId)
  if (assignment === null) throw notFound()
  const org = await ctx.store.organisations.get(data.orgId)
  if (org === null) throw notFound()
  const clientCtx: Ctx = { ...ctx, orgId: org.id }
  const approval = await officerApprovalForOrg(clientCtx)
  return {
    client: { orgId: org.id, name: org.name, plan: org.plan, packId: org.sectorPackIds[0] ?? null },
    namedAsOfficer: assignment.namedAsOfficer,
    officerApproved: approval.mayDecide,
    queue: assignment.namedAsOfficer ? await queueForOfficer(clientCtx) : null,
    notes: await notesFor(ctx, user, org.id),
  }
}

async function notesFor(ctx: Ctx, user: UserActor, clientOrgId: string): Promise<HandoffNote[]> {
  const events = await ctx.store.events.list(storeCaller(ctx), user.orgId, { subjectType: 'client', subjectId: clientOrgId, kind: 'desk.handoff_note' })
  return events
    .map((event) => ({ id: `${event.at}:${event.actor}`, note: event.summary, authorName: demoDisplayName(event.actor), isYou: event.actor === user.userId, at: event.at }))
    .sort((a, b) => (a.at < b.at ? 1 : -1))
}

export const addHandoffNoteInput = z.object({
  orgId: z.string().min(1).max(120),
  note: z.string().trim().min(3).max(1000),
})
export type AddHandoffNoteInput = z.input<typeof addHandoffNoteInput>

/** Leave a note for the next desk officer on a client. Officer-only, on the desk's own record, append-only. */
export async function addHandoffNote(ctx: Ctx, input: AddHandoffNoteInput) {
  const user = requireDeskOfficer(ctx)
  const data = parse(addHandoffNoteInput, input)
  if (ctx.orgId !== user.orgId) throw notPermitted()
  if ((await assignmentFor(ctx, user, data.orgId)) === null) throw notFound()
  await emit(ctx, { subjectType: 'client', subjectId: data.orgId, kind: 'desk.handoff_note', summary: data.note, payload: { length: data.note.length }, officerOnly: true })
  return { added: true as const }
}
