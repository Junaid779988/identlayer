'use server'

/**
 * The reuse step's server actions (M10). Like the rest of the link flow, each
 * checks the token again (runLinkAction) and acts only for the party on the
 * link. The organisation the identity is shared with is the one on the link,
 * never one named by the browser.
 */
import { runLinkAction } from '@/server/action'
import { shareReusedIdentity, withdrawReuseConsent, type ShareReusedIdentityInput } from '@/server/usecases'

export async function shareReusedIdentityAction(token: string, input: ShareReusedIdentityInput) {
  return runLinkAction(token, {}, (ctx) => shareReusedIdentity(ctx, input))
}

export async function withdrawReuseConsentAction(token: string) {
  return runLinkAction(token, {}, (ctx) => withdrawReuseConsent(ctx))
}
