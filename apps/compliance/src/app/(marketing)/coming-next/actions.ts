'use server'

/**
 * "Tell me when it is ready" (/coming-next). Hands one plain-text email to
 * the same gateway and inbox as "Request a walkthrough" (see
 * ../contact/actions.ts): in local mode the outbox, and outside it nothing is
 * sent until IDENTLAYER_WALKTHROUGH_TO is set, and the form says so.
 */
import { getTranslations } from 'next-intl/server'
import { checkNotify, type NotifyState } from '@/components/marketing/coming/notify'
import { getWalkthroughDeps } from '@/server/context'
import { requestWalkthrough as send, walkthroughDoor } from '@/server/usecases'

export async function tellMeWhenReady(_previous: NotifyState, form: FormData): Promise<NotifyState> {
  const raw = form.get('email')
  const email = typeof raw === 'string' ? raw.slice(0, 300) : ''

  /* One try at the walkthrough door first, counted with /contact's (see ../contact/actions.ts): over the limit, nothing is checked or sent. */
  const deps = await getWalkthroughDeps()
  const pass = await walkthroughDoor(deps)
  if (pass === null) return { status: 'limited', email }

  /* A field people never see. Anything typed into it came from a script: say it was sent, send nothing. */
  const trap = form.get('website')
  if (typeof trap === 'string' && trap !== '') return { status: 'sent', email }

  const check = checkNotify({ email: raw, sector: form.get('sector') })
  if (!check.ok) return { status: 'invalid', email }

  if (deps.to === null) return { status: 'closed', email }

  const t = await getTranslations('marketing.comingNext')
  const sector = t(`sectors.${check.sector}.name`)
  try {
    await send(deps, pass, { subject: t('form.subject', { sector }), text: t('form.text', { sector, email: check.email }) })
    return { status: 'sent', email: check.email }
  } catch (error) {
    console.error('[coming-next] not sent:', error instanceof Error ? error.name : 'unknown')
    return { status: 'failed', email }
  }
}
