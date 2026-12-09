/**
 * How a server action is written. One call does the four steps in order:
 * authorise (the surface's gate), validate (inside the use-case, with its zod
 * schema), run the use-case, revalidate the pages that show the result.
 *
 *   'use server'
 *   export async function recordDecisionAction(input: RecordDecisionInput) {
 *     return runAction({ surface: 'console', revalidate: ['/console'] }, (ctx) => recordDecision(ctx, input))
 *   }
 *
 * The browser gets an ActionResult: the data, or a code and a message that is
 * safe to show.
 */
import 'server-only'
import { revalidatePath } from 'next/cache'
import type { SurfaceId } from './access'
import { toActionResult, type ActionResult } from './action-result'
import { getContext, getLinkContext } from './context'
import type { Ctx } from './usecases'

export type { ActionResult } from './action-result'

export async function runAction<T>(
  options: { surface: SurfaceId; orgId?: string; revalidate?: readonly string[] },
  work: (ctx: Ctx) => Promise<T>,
): Promise<ActionResult<T>> {
  const result = await toActionResult(
    async () => work(await getContext(options.surface, options.orgId !== undefined ? { orgId: options.orgId } : {})),
    (error) => console.error('[action] unexpected error:', error instanceof Error ? error.name : 'unknown'),
  )
  if (result.ok) for (const path of options.revalidate ?? []) revalidatePath(path)
  return result
}

/**
 * The same for the buyer link pages, where there is no signed-in person. The
 * token comes from the page's address and is checked again on every call
 * (expiry, single use, rate limit). A link that does not open answers
 * `not_found` whatever the reason, and `blocked` only for "slow down".
 *
 *   'use server'
 *   export async function recordConsentAction(token: string, input: RecordConsentInput) {
 *     return runLinkAction(token, { revalidate: [`/l/${token}`] }, (ctx) => recordConsent(ctx, input))
 *   }
 */
export async function runLinkAction<T>(token: string, options: { revalidate?: readonly string[] }, work: (ctx: Ctx) => Promise<T>): Promise<ActionResult<T>> {
  const opened = await getLinkContext(typeof token === 'string' ? token : '')
  if (!opened.ok) {
    return opened.reason === 'rate_limited'
      ? { ok: false, code: 'blocked', message: 'Too many tries. Wait a minute and try again.', details: [] }
      : { ok: false, code: 'not_found', message: 'This link is not available', details: [] }
  }
  const result = await toActionResult(
    () => work(opened.ctx),
    (error) => console.error('[link action] unexpected error:', error instanceof Error ? error.name : 'unknown'),
  )
  if (result.ok) for (const path of options.revalidate ?? []) revalidatePath(path)
  return result
}
