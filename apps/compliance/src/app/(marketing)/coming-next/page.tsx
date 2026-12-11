/**
 * /coming-next (docs/site/v2/DIRECTION.md, sections 9 and 10.7): the three
 * kinds of business whose rules are written into identlayer, each with a
 * demo-only workspace and none offered yet. Each row links to that
 * sector's own page (/precious-metals-and-stones, /corporate-service-providers,
 * /auditors-and-accountants), which says what is built today; this page keeps
 * the one form. The old /sectors/* paths redirect (308) to those pages
 * (next.config.ts). What is coming next is read from
 * src/config/availability.ts, never from a pack's status.
 *
 * One ruled list, one row per kind of business with its anchor, then one
 * form that asks which of the three. The first build gave each its own
 * block and its own form, three times the same shape. Static. One sentence
 * on who each is for; no rules, amounts or dates.
 */
import { getTranslations } from 'next-intl/server'
import { NotifyForm } from '@/components/marketing/coming/NotifyForm'
import { ROUTES } from '@/components/marketing/site/links'
import { Head, Lede, Section, TextLink } from '@/components/marketing/site/type'
import { COMING_NEXT } from '@/config/availability'
import { tellMeWhenReady } from './actions'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/coming/coming.css'

export const generateMetadata = () => pageMetadata('comingNext')

export default async function ComingNextPage() {
  const t = await getTranslations('marketing.comingNext')
  const words = {
    which: t('form.which'),
    email: t('form.email'),
    button: t('form.button'),
    sending: t('form.sending'),
    consent: t('form.consent'),
    sent: t('form.sent', { email: '{email}' }),
    invalid: t('form.invalid'),
    closed: t('form.closed'),
    failed: t('form.failed'),
    limited: t('form.limited'),
  }
  const sectors = COMING_NEXT.map((entry) => ({ key: entry.key, anchor: entry.anchor, name: t(`sectors.${entry.key}.name`) }))
  return (
    <>
      <PageLd page="comingNext" />
      <section className="ed-cnhero" aria-labelledby="cn-head">
        <div className="ed-wrap ed-grid">
          <Head as="h1" id="cn-head">
            {t('title')}
          </Head>
          <Lede>
            <p>{t('lede')}</p>
          </Lede>
        </div>
      </section>
      <section className="ed-cn" aria-label={t('listLabel')}>
        <div className="ed-wrap ed-grid">
          <ul className="ed-cn-list">
            {COMING_NEXT.map((entry) => (
              <li key={entry.key} id={entry.anchor} className="ed-cn-row">
                <h2 className="ed-cn-name">{t(`sectors.${entry.key}.name`)}</h2>
                <p className="ed-cn-who">{t(`sectors.${entry.key}.who`)}</p>
                <p className="ed-cn-more">
                  <TextLink href={ROUTES[entry.key]}>{t('more')}</TextLink>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <Section className="ed-cn-ask" labelledBy="cn-ask-head">
        <h2 id="cn-ask-head" className="ed-cn-ask-head">
          {t('form.title')}
        </h2>
        <div className="ed-cn-side">
          <NotifyForm sectors={sectors} action={tellMeWhenReady} words={words} />
        </div>
      </Section>
      <Section className="ed-cn-open">
        <p className="ed-cn-open-line">
          {t('open')} <TextLink href={ROUTES.realEstate}>{t('openLink')}</TextLink>
        </p>
      </Section>
    </>
  )
}
