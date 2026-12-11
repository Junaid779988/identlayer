import { z } from 'zod'
import { walkthroughRequestHtml } from '../email/templates'
import type { EmailGateway } from '../gateways/types'
import { notPermitted, parse, UseCaseError } from './_ctx'
import { throughDoor, type PublicDoor } from './_door'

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
  /**
   * The rate limits of the walkthrough forms ("Request a walkthrough" on
   * /contact and "Tell me when it is ready" on /coming-next count together:
   * both send to the same inbox). Brief 16; the numbers are ours (question 155).
   */
  door: PublicDoor
}

/** Proof that one try was counted at the door and allowed. Used once. */
export interface WalkthroughPass {
  readonly counted: true
}
const issued = new WeakSet<WalkthroughPass>()

/**
 * Count one try at the walkthrough door. The forms call this first, before
 * the hidden field, the checks or whether an inbox is configured, so a
 * limited request learns none of them: null, and the form says only to wait.
 */
export async function walkthroughDoor(deps: Pick<RequestWalkthroughDeps, 'door'>): Promise<WalkthroughPass | null> {
  if (!(await throughDoor(deps.door))) return null
  const pass: WalkthroughPass = Object.freeze({ counted: true as const })
  issued.add(pass)
  return pass
}

/**
 * Hand one walkthrough request to the email gateway, with a pass from
 * walkthroughDoor: the plain text as
 * written, and the same lines on the brand template as the HTML part.
 * Refuses with not_configured when there is nowhere to send it.
 */
export async function requestWalkthrough(deps: RequestWalkthroughDeps, pass: WalkthroughPass, input: RequestWalkthroughInput): Promise<{ sent: true }> {
  /* Nothing is sent without a try counted at the door, and each pass sends once. */
  if (!issued.delete(pass)) throw notPermitted()
  const data = parse(requestWalkthroughInput, input)
  if (deps.to === null) throw new UseCaseError('not_configured', 'Walkthrough requests are not configured')
  await deps.email.send({ to: deps.to, subject: data.subject, text: data.text, html: walkthroughRequestHtml(data), tag: 'walkthrough_request', sentAt: deps.now.toISOString() })
  return { sent: true }
}
