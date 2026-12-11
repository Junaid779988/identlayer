/**
 * Contact and "Book a walkthrough" (docs/site/v2/DIRECTION.md, section
 * 10.10). The head, the lede and the form in columns 1 to 7; beside them, one
 * plain line on what happens to a request. No calendar widget, no response
 * time and no address: the owner has chosen none of them yet. The page is
 * static; the form posts to a server action that writes to the email gateway
 * (the outbox in local mode).
 */
import { getTranslations } from 'next-intl/server'
import { WalkthroughForm, type WalkthroughWords } from '@/components/marketing/contact/WalkthroughForm'
import { LICENCES, LIMITS } from '@/components/marketing/contact/walkthrough'
import { Head, Lede, Section } from '@/components/marketing/site/type'
import { formatNumber } from '@/i18n/format'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import { requestWalkthrough } from './actions'
import '@/components/marketing/company/company.css'

export const generateMetadata = () => pageMetadata('contact')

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
      limited: t('form.errors.limited'),
    },
    sent: { title: t('form.sent.title'), body: t('form.sent.body'), again: t('form.sent.again') },
  }
  return (
    <>
      <PageLd page="contact" />
      <Section className="ed-co-top ed-ct" labelledBy="ct-head" rule={false}>
        <Head as="h1" id="ct-head">
          {t('title')}
        </Head>
        <Lede>
          <p>{t('lede')}</p>
        </Lede>
        <aside className="ed-ct-aside">
          <p>{t('aside')}</p>
        </aside>
        <WalkthroughForm words={words} action={requestWalkthrough} />
      </Section>
    </>
  )
}
