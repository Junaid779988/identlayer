/**
 * Contact and "Book a walkthrough" (docs/site/DIRECTION.md, section 10.12).
 *
 * 7 + 5: the form, then what happens next as three numbered steps on a
 * spine. No calendar widget, no response time and no address: the owner has
 * chosen none of them yet. The page is static; the form posts to a server
 * action that writes to the email gateway (the outbox in local mode).
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { WalkthroughForm, type WalkthroughWords } from '@/components/marketing/contact/WalkthroughForm'
import { LICENCES, LIMITS } from '@/components/marketing/contact/walkthrough'
import { PageHero } from '@/components/marketing/inner/PageHero'
import { Reveal } from '@/components/marketing/motion/Reveal'
import { formatNumber } from '@/i18n/format'
import { requestWalkthrough } from './actions'
import '@/components/marketing/inner/inner.css'
import '@/components/marketing/pages.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.contact.meta')
  const title = t('title')
  const description = t('description')
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: '/contact' },
    openGraph: { title, description, url: '/contact', siteName: 'identlayer', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function ContactPage() {
  const t = await getTranslations('marketing.contact')
  const words: WalkthroughWords = {
    label: t('form.label'),
    name: t('form.name'),
    email: t('form.email'),
    organisation: t('form.organisation'),
    licence: t('form.licence'),
    licenceHint: t('form.licenceHint'),
    licenceOptions: Object.fromEntries(LICENCES.map((licence) => [licence, t(`form.licenceOptions.${licence}`)])) as WalkthroughWords['licenceOptions'],
    deals: t('form.deals'),
    topics: t('form.topics'),
    optional: t('form.optional'),
    trap: t('form.trap'),
    submit: t('form.submit'),
    submitting: t('form.submitting'),
    errors: {
      name: t('form.errors.name'),
      email: t('form.errors.email'),
      organisation: t('form.errors.organisation'),
      licence: t('form.errors.licence'),
      deals: t('form.errors.deals'),
      topics: t('form.errors.topics', { max: formatNumber(LIMITS.topics) }),
      long: {
        name: t('form.errors.long', { max: formatNumber(LIMITS.name) }),
        organisation: t('form.errors.long', { max: formatNumber(LIMITS.organisation) }),
      },
      summary: t('form.errors.summary'),
      closed: t('form.errors.closed'),
      failed: t('form.errors.failed'),
    },
    sent: { title: t('form.sent.title'), body: t('form.sent.body'), again: t('form.sent.again') },
  }
  const steps = (['one', 'two', 'three'] as const).map((key) => t(`next.${key}`))

  return (
    <>
      <PageHero id="contact-title" title={t('title')} sub={t('sub')} className="mk-ct-hero" />
      <div className="mk-ct">
        <div className="mk-wrap mk-ct-grid">
          <div className="mk-ct-main">
            <WalkthroughForm words={words} action={requestWalkthrough} />
          </div>
          <aside aria-labelledby="ct-next-title" className="mk-ct-aside">
            <Reveal>
              <h2 id="ct-next-title" className="mk-ct-next-title">
                {t('next.title')}
              </h2>
            </Reveal>
            <ol className="mk-ct-steps">
              {steps.map((step, index) => (
                <Reveal as="li" key={step} step={Math.min(3, index + 1) as 1 | 2 | 3} className="mk-ct-step">
                  <span className="mk-ct-step-n" aria-hidden>
                    {index + 1}
                  </span>
                  <span className="mk-ct-step-text">{step}</span>
                </Reveal>
              ))}
            </ol>
          </aside>
        </div>
      </div>
    </>
  )
}
