import { z } from 'zod'
import { walkthroughRequestHtml } from '../email/templates'
import type { EmailGateway } from '../gateways/types'
import { parse, UseCaseError } from './_ctx'

export const requestWalkthroughInput = z.object({
  subject: z.string().trim().min(1).max(300),
  text: z.string().min(1).max(10000),
})
export type RequestWalkthroughInput = z.input<typeof requestWalkthroughInput>

/**
 * What "Request a walkthrough" needs. Nobody is signed in on the marketing
 * site, so there is no Ctx: like sign-up, it takes its parts. `to` is null
 * when no inbox is configured outside local mode (open question 66).
 */
export interface RequestWalkthroughDeps {
  email: EmailGateway
  to: string | null
  now: Date
}

/**
 * Hand one walkthrough request to the email gateway: the plain text as
 * written, and the same lines on the brand template as the HTML part.
 * Refuses with not_configured when there is nowhere to send it.
 */
export async function requestWalkthrough(deps: RequestWalkthroughDeps, input: RequestWalkthroughInput): Promise<{ sent: true }> {
  const data = parse(requestWalkthroughInput, input)
  if (deps.to === null) throw new UseCaseError('not_configured', 'Walkthrough requests are not configured')
  await deps.email.send({ to: deps.to, subject: data.subject, text: data.text, html: walkthroughRequestHtml(data), tag: 'walkthrough_request', sentAt: deps.now.toISOString() })
  return { sent: true }
}
