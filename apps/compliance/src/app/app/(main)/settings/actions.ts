'use server'

import { runAction } from '@/server/action'
import { updateBranding } from '@/server/usecases'

/** "Save colour" for the link pages. */
export async function updateBrandingAction(accentColour: string | null) {
  return runAction({ surface: 'workspace', revalidate: ['/app/settings'] }, async (ctx) => updateBranding(ctx, { accentColour }))
}
