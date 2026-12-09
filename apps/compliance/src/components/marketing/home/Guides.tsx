/**
 * "The rules, in plain words." The first three guides as index cards with
 * the cobalt "Guide" tab, 6 + 3 + 3. Each card names the document it explains,
 * read from the same table the sector packs cite.
 */
import { GUIDANCE_DOCUMENTS, type GuidanceDocumentId } from '@identlayer/core'
import { IndexTab } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { Reveal } from '../motion/Reveal'
import { Arrow, ArrowLink, Lead, Section } from '../site/parts'

const GUIDES: readonly { key: 'supervisor' | 'owners' | 'funds'; slug: string; source: GuidanceDocumentId }[] = [
  { key: 'supervisor', slug: 'who-supervises-real-estate-brokers', source: 'dnfbp-guidelines' },
  { key: 'owners', slug: 'beneficial-owners-25-percent', source: 'dnfbp-guidelines' },
  { key: 'funds', slug: 'source-of-funds', source: 're-supplemental' },
]

export async function Guides() {
  const t = await getTranslations('marketing.guides')
  return (
    <Section labelledBy="guides-title" className="mk-guides">
      <div className="mk-split-head">
        <Reveal>
          <h2 id="guides-title" className="mk-h2">
            {t('title')}
          </h2>
        </Reveal>
        <Reveal step={1}>
          <Lead className="mk-lead-sm">{t('body')}</Lead>
        </Reveal>
      </div>
      <ul className="mk-guide-grid">
        {GUIDES.map((guide, index) => (
          <Reveal as="li" key={guide.slug} step={index as 0 | 1 | 2}>
            <NextLink href={`/guides/${guide.slug}`} className="mk-sector mk-guide">
              <span className="mk-card-tab mk-rv-tab">
                <IndexTab sector="cobalt">{t('tab')}</IndexTab>
              </span>
              <span className="mk-sector-face">
                <span className="mk-sector-name">{t(`${guide.key}.title`)}</span>
                <span className="mk-sector-lead">{t(`${guide.key}.body`)}</span>
                <span className="mk-guide-source">{t('source', { document: GUIDANCE_DOCUMENTS[guide.source].title })}</span>
                <Arrow />
              </span>
            </NextLink>
          </Reveal>
        ))}
      </ul>
      <Reveal className="mk-after">
        <ArrowLink href="/guides">{t('more')}</ArrowLink>
      </Reveal>
    </Section>
  )
}
