'use server'

import { runAction } from '@/server/action'
import { removeBrandingLogo, updateBranding, updateLinkDefaults, updateNotificationPreferences, uploadBrandingLogo } from '@/server/usecases'
import { LOGO_MAX_BYTES } from '@identlayer/core'

const options = { surface: 'workspace' as const, revalidate: ['/app/settings'] }

/** "Save colour" for the link pages. */
export async function updateBrandingAction(accentColour: string | null) {
  return runAction(options, async (ctx) => updateBranding(ctx, { accentColour }))
}

/** "Save link lifetime". */
export async function updateLinkDefaultsAction(linkLifetimeHours: number) {
  return runAction(options, async (ctx) => updateLinkDefaults(ctx, { linkLifetimeHours }))
}

/** "Save email preferences". Only the keys the form shows are sent; the use-case refuses any other. */
export async function updateNotificationsAction(values: Record<string, boolean>) {
  return runAction(options, async (ctx) =>
    updateNotificationPreferences(ctx, {
      ...(typeof values['officerReminders'] === 'boolean' ? { officerReminders: values['officerReminders'] } : {}),
      ...(typeof values['agentUpdates'] === 'boolean' ? { agentUpdates: values['agentUpdates'] } : {}),
    }),
  )
}

/** "Upload logo". The bytes are checked by the use-case; the browser's name and type are not used. */
export async function uploadLogoAction(form: FormData) {
  return runAction(options, async (ctx) => {
    const file = form.get('logo')
    if (!(file instanceof Blob)) return { ok: false as const, reason: 'empty' }
    if (file.size > LOGO_MAX_BYTES) return { ok: false as const, reason: 'size' }
    const result = await uploadBrandingLogo(ctx, { bytes: new Uint8Array(await file.arrayBuffer()) })
    return result.ok ? { ok: true as const } : { ok: false as const, reason: result.reason }
  })
}

/** "Remove logo". */
export async function removeLogoAction() {
  return runAction(options, async (ctx) => removeBrandingLogo(ctx))
}
