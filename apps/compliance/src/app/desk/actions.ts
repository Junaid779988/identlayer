'use server'

import { safeDeskConsolePath } from '@identlayer/core'
import { redirect } from 'next/navigation'
import { runAction } from '@/server/action'
import { setDeskClientInSession } from '@/server/desk-session'
import { addHandoffNote, openDeskClient } from '@/server/usecases'

/** "Add note" on a client page. Bound to the client's organisation id. */
export async function addHandoffNoteAction(orgId: string, values: Record<string, string>) {
  return runAction({ surface: 'desk', revalidate: [`/desk/clients/${encodeURIComponent(orgId)}`] }, (ctx) => addHandoffNote(ctx, { orgId, note: typeof values['note'] === 'string' ? values['note'] : '' }))
}

/**
 * "Open" on a queue item, or "Open console" on a client. The use-case checks
 * that the officer is the client's named officer or approved deputy and
 * records the opening; only then is the client put in the session. The path
 * names a console screen only, and anything else lands on the console home.
 * A refusal goes to the client's page on the desk, which says why.
 */
export async function openDeskClientAction(orgId: string, path: string): Promise<void> {
  const client = typeof orgId === 'string' ? orgId : ''
  const opened = await runAction({ surface: 'desk' }, (ctx) => openDeskClient(ctx, { orgId: client }))
  if (!opened.ok) redirect(client === '' ? '/desk' : `/desk/clients/${encodeURIComponent(client)}`)
  await setDeskClientInSession(opened.data.orgId)
  redirect(safeDeskConsolePath(path))
}
