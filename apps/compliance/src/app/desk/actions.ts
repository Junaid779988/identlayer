'use server'

import { runAction } from '@/server/action'
import { addHandoffNote } from '@/server/usecases'

/** "Add note" on a client page. Bound to the client's organisation id. */
export async function addHandoffNoteAction(orgId: string, values: Record<string, string>) {
  return runAction({ surface: 'desk', revalidate: [`/desk/clients/${encodeURIComponent(orgId)}`] }, (ctx) => addHandoffNote(ctx, { orgId, note: typeof values['note'] === 'string' ? values['note'] : '' }))
}
