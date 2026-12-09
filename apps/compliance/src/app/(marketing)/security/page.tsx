/**
 * Security and data handling (docs/site/DIRECTION.md, section 10.6).
 *
 * Written from docs/DATA.md and the code it describes. It states only what is
 * built, marks what is planned as "Before launch", and says plainly what is
 * not decided. No certification, audit, encryption standard, uptime figure,
 * hosting region or processor is named until DATA.md records it as decided
 * (open questions 19 to 21 and 55 in docs/OPEN_QUESTIONS.md).
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { Info } from 'lucide-react'
import { PageHero } from '@/components/marketing/inner/PageHero'
import { Status } from '@/components/marketing/inner/Status'
import { Reveal } from '@/components/marketing/motion/Reveal'
import { AccessTable } from '@/components/marketing/security/AccessTable'
import { TwoViews } from '@/components/marketing/security/TwoViews'
import { ROUTES } from '@/components/marketing/site/links'
import { ArrowLink, Caption } from '@/components/marketing/site/parts'
import '@/components/marketing/inner/inner.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.securityPage.meta')
  const title = t('title')
  const description = t('description')
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: '/security' },
    openGraph: { title, description, url: '/security', siteName: 'identlayer', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

const KEEP = ['firm', 'team', 'deals', 'parties', 'identity', 'screening', 'funds', 'risk', 'reports', 'record'] as const
const NOT_KEEP = ['links', 'logs', 'cards'] as const
/* Read from docs/DATA.md, "Security measures in the build" and "Where it is processed". */
const RECORD = [
  { key: 'append', built: true },
  { key: 'chain', built: true },
  { key: 'files', built: true },
  { key: 'links', built: true },
  { key: 'uploads', built: true },
  { key: 'mfa', built: true },
  { key: 'signed', built: false },
] as const
const OPEN = ['region', 'processors', 'transfer', 'certs'] as const
const PARTS = ['keep', 'notKeep', 'access', 'tipping', 'record', 'retention', 'open', 'questions'] as const

export default async function SecurityPage() {
  const t = await getTranslations('marketing.securityPage')
  const inner = await getTranslations('marketing.inner')
  const id = (part: (typeof PARTS)[number]) => `sec-${part}`
  return (
    <>
      <PageHero id="security-title" title={t('title')} sub={t('sub')}>
        <p className="mk-today">
          <Info aria-hidden size={18} strokeWidth={1.75} />
          {t('today')}
        </p>
      </PageHero>
      <div className="mk-wrap mk-sec">
        <nav aria-label={t('contents')} className="mk-sec-toc">
          <p>{t('contents')}</p>
          <ol>
            {PARTS.map((part) => (
              <li key={part}>
                <a href={`#${id(part)}`}>{t(`${part}.title`).replace(/\.$/, '')}</a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="mk-sec-body">
          <section id={id('keep')} aria-labelledby={`${id('keep')}-h`} className="mk-sec-part">
            <Reveal>
              <h2 id={`${id('keep')}-h`}>{t('keep.title')}</h2>
              <p className="mk-sec-lead">{t('keep.lead')}</p>
            </Reveal>
            <Reveal step={1}>
              <dl className="mk-keep">
                <div className="mk-keep-head" aria-hidden>
                  <span>{t('keep.what')}</span>
                  <span>{t('keep.why')}</span>
                </div>
                {KEEP.map((row) => (
                  <div key={row} className="mk-keep-row">
                    <dt>{t(`keep.rows.${row}.what`)}</dt>
                    <dd>{t(`keep.rows.${row}.why`)}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </section>

          <section id={id('notKeep')} aria-labelledby={`${id('notKeep')}-h`} className="mk-sec-part">
            <Reveal>
              <h2 id={`${id('notKeep')}-h`}>{t('notKeep.title')}</h2>
            </Reveal>
            <ul className="mk-sec-items">
              {NOT_KEEP.map((item, index) => (
                <Reveal as="li" key={item} step={Math.min(3, index + 1) as 1 | 2 | 3}>
                  <h3>{t(`notKeep.${item}.title`)}</h3>
                  <p>{t(`notKeep.${item}.body`)}</p>
                </Reveal>
              ))}
            </ul>
          </section>

          <section id={id('access')} aria-labelledby={`${id('access')}-h`} className="mk-sec-part">
            <Reveal>
              <h2 id={`${id('access')}-h`}>{t('access.title')}</h2>
              <p className="mk-sec-lead">{t('access.lead')}</p>
            </Reveal>
            <Reveal step={1} className="mk-sec-wide">
              <AccessTable />
            </Reveal>
          </section>

          <section id={id('tipping')} aria-labelledby={`${id('tipping')}-h`} className="mk-sec-part">
            <Reveal>
              <h2 id={`${id('tipping')}-h`}>{t('tipping.title')}</h2>
              <p className="mk-sec-lead">{t('tipping.lead')}</p>
              <p className="mk-sec-p">{t('tipping.gap')}</p>
            </Reveal>
            <Reveal step={1} className="mk-sec-wide">
              <TwoViews />
              <Caption>{t('tipping.demo')}</Caption>
            </Reveal>
          </section>

          <section id={id('record')} aria-labelledby={`${id('record')}-h`} className="mk-sec-part">
            <Reveal>
              <h2 id={`${id('record')}-h`}>{t('record.title')}</h2>
            </Reveal>
            <ul className="mk-sec-items">
              {RECORD.map(({ key, built }, index) => (
                <Reveal as="li" key={key} step={Math.min(3, index) as 0 | 1 | 2 | 3} className="mk-sec-item">
                  <h3>{t(`record.items.${key}.title`)}</h3>
                  <p>{t(`record.items.${key}.body`)}</p>
                  <Status done={built} label={built ? inner('inBuild') : inner('beforeLaunch')} />
                </Reveal>
              ))}
            </ul>
            <Reveal className="mk-after">
              <ArrowLink href="/inspection">{t('record.more')}</ArrowLink>
            </Reveal>
          </section>

          <section id={id('retention')} aria-labelledby={`${id('retention')}-h`} className="mk-sec-part">
            <Reveal>
              <h2 id={`${id('retention')}-h`}>{t('retention.title')}</h2>
              <p className="mk-sec-p">{t('retention.body')}</p>
              <p className="mk-sec-note">
                <Status done={false} label={t('retention.notBuilt')} />
              </p>
            </Reveal>
          </section>

          <section id={id('open')} aria-labelledby={`${id('open')}-h`} className="mk-sec-part">
            <Reveal>
              <h2 id={`${id('open')}-h`}>{t('open.title')}</h2>
              <p className="mk-sec-lead">{t('open.lead')}</p>
            </Reveal>
            <Reveal step={1}>
              <dl className="mk-open">
                {OPEN.map((row) => (
                  <div key={row} className="mk-open-row">
                    <dt>{t(`open.rows.${row}.what`)}</dt>
                    <dd>{row === 'certs' ? <span className="mk-state">{t(`open.rows.${row}.state`)}</span> : <Status done={false} label={t(`open.rows.${row}.state`)} />}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </section>

          <section id={id('questions')} aria-labelledby={`${id('questions')}-h`} className="mk-sec-part">
            <Reveal>
              <h2 id={`${id('questions')}-h`}>{t('questions.title')}</h2>
              <p className="mk-sec-p">{t('questions.body')}</p>
              <NextLink href={ROUTES.contact} className="mk-btn mk-btn-quiet mk-sec-btn">
                {t('questions.button')}
              </NextLink>
            </Reveal>
          </section>
        </div>
      </div>
    </>
  )
}
