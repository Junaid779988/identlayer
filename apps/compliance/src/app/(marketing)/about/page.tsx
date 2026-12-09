/**
 * About (docs/site/DIRECTION.md, section 10.11).
 *
 * Reading width and one graphic, the logo's construction. Only what is
 * true: no team, founders, investors, customers, offices or history. Where
 * the packs stand is read from the packs (site/sectors.ts), so this page
 * changes when they do.
 */
import type { SectorPackId } from '@identlayer/core'
import { cx } from '@identlayer/ui'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { MarkConstruction } from '@/components/marketing/about/MarkConstruction'
import { PageHero } from '@/components/marketing/inner/PageHero'
import { Status } from '@/components/marketing/inner/Status'
import { Reveal } from '@/components/marketing/motion/Reveal'
import { Closing } from '@/components/marketing/site/Closing'
import { Section } from '@/components/marketing/site/parts'
import { sectorKey, sectorStage } from '@/components/marketing/site/sectors'
import '@/components/marketing/inner/inner.css'
import '@/components/marketing/pages.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.about.meta')
  const title = t('title')
  const description = t('description')
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: '/about' },
    openGraph: { title, description, url: '/about', siteName: 'identlayer', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

const ORDER: readonly SectorPackId[] = ['ae.real_estate', 'ae.dpms', 'ae.csp', 'ae.auditors']

export default async function AboutPage() {
  const t = await getTranslations('marketing.about')
  const s = await getTranslations('marketing.sectors')
  const principles = (['decides', 'cites', 'kept'] as const).map((key) => ({ key, title: t(`believe.${key}.title`), body: t(`believe.${key}.body`) }))
  const stageWord = { open: t('where.open'), written: t('where.written'), not_built: t('where.notBuilt') } as const

  return (
    <>
      <PageHero id="about-title" title={t('title')} sub={t('sub')} />

      <Section labelledBy="why-title" className="mk-ab-why">
        <div className="mk-ab-read">
          <Reveal>
            <h2 id="why-title" className="mk-ab-h">
              {t('why.title')}
            </h2>
            <p className="mk-ab-p">{t('why.body')}</p>
          </Reveal>
        </div>
      </Section>

      <Section labelledBy="believe-title" tone="mist" className="mk-ab-believe">
        <Reveal>
          <h2 id="believe-title" className="mk-h2">
            {t('believe.title')}
          </h2>
        </Reveal>
        <ol className="mk-ab-principles">
          {principles.map((item, index) => (
            <Reveal as="li" key={item.key} step={Math.min(3, index + 1) as 1 | 2 | 3} className="mk-ab-principle">
              <span className="mk-ab-principle-n" aria-hidden>
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </Reveal>
          ))}
        </ol>
      </Section>

      <Section labelledBy="name-title" className="mk-ab-name">
        <div className="mk-ab-name-grid">
          <Reveal className="mk-ab-name-words">
            <h2 id="name-title" className="mk-ab-h">
              {t('name.title')}
            </h2>
            <p className="mk-ab-p">{t('name.body')}</p>
          </Reveal>
          <MarkConstruction />
        </div>
      </Section>

      <Section labelledBy="where-title" tone="mist" className="mk-ab-where">
        <div className="mk-ab-read">
          <Reveal>
            <h2 id="where-title" className="mk-ab-h">
              {t('where.title')}
            </h2>
            <p className="mk-ab-p">{t('where.body')}</p>
          </Reveal>
          <ul className="mk-ab-packs">
            {ORDER.map((id, index) => {
              const stage = sectorStage(id)
              return (
                <Reveal as="li" key={id} step={Math.min(3, index) as 0 | 1 | 2 | 3} className={cx('mk-ab-pack', stage === 'open' && 'is-open')}>
                  <span className="mk-ab-pack-name">{s(`${sectorKey(id)}.name`)}</span>
                  <Status done={stage === 'open'} label={stageWord[stage]} />
                </Reveal>
              )
            })}
          </ul>
        </div>
      </Section>

      <Closing title={t('closing.title')} body={t('closing.body')} />
    </>
  )
}
