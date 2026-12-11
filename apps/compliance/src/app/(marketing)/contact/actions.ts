'use server'

/**
 * "Request a walkthrough" (/contact). Checks the request with the same rules
 * the browser ran, then hands one plain-text email to the email gateway: in
 * local mode that is the outbox (`.data/outbox.json`, shown at /dev/outbox),
 * and nothing leaves the machine.
 *
 * Where requests go is not decided (docs/OPEN_QUESTIONS.md, question 66).
 * In local mode they are addressed to a reserved `.invalid` address unless
 * `IDENTLAYER_WALKTHROUGH_TO` names one. Outside local mode nothing is sent
 * until that variable is set, and the form says so.
 */
import { getTranslations } from 'next-intl/server'
import { checkWalkthrough, type WalkthroughState } from '@/components/marketing/contact/walkthrough'
import { getWalkthroughDeps } from '@/server/context'
import { requestWalkthrough as sendWalkthrough, walkthroughDoor } from '@/server/usecases'

const KEPT = ['name', 'email', 'organisation', 'licence', 'deals', 'topics'] as const

export async function requestWalkthrough(_previous: WalkthroughState, form: FormData): Promise<WalkthroughState> {
  const input: Record<string, unknown> = {}
  const values: Record<string, string> = {}
  for (const key of KEPT) {
    const value = form.get(key)
    input[key] = value
    if (typeof value === 'string') values[key] = value.slice(0, 2000)
  }

  /*
   * One try at the walkthrough door first (brief 16; the numbers in context.ts, question 155). Over the
   * limit the answer is the same whatever was typed: not whether the hidden field was filled, the fields
   * were right or an inbox is configured, and nothing is sent.
   */
  const deps = await getWalkthroughDeps()
  const pass = await walkthroughDoor(deps)
  if (pass === null) return { status: 'limited', values }

  /* A field people never see. Anything typed into it came from a script: say it was sent, send nothing. */
  const trap = form.get('website')
  if (typeof trap === 'string' && trap !== '') return { status: 'sent' }

  const check = checkWalkthrough(input)
  if (!check.ok) return { status: 'invalid', problems: check.problems, values }

  if (deps.to === null) return { status: 'closed', values }

  const t = await getTranslations('marketing.contact')
  const { request } = check
  const none = t('email.none')
  const text = [
    t('email.intro'),
    '',
    t('email.name', { value: request.name }),
    t('email.email', { value: request.email }),
    t('email.organisation', { value: request.organisation }),
    t('email.licence', { value: t(`form.licenceOptions.${request.licence}`) }),
    t('email.deals', { value: request.deals === null ? none : String(request.deals) }),
    t('email.topics', { value: request.topics === '' ? none : request.topics }),
  ].join('\n')

  try {
    await sendWalkthrough(deps, pass, { subject: t('email.subject', { organisation: request.organisation }), text })
    return { status: 'sent' }
  } catch (error) {
    /* The error name only: a provider's message can quote the address. */
    console.error('[walkthrough] not sent:', error instanceof Error ? error.name : 'unknown')
    return { status: 'failed', values }
  }
}
