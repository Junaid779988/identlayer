/**
 * /guides (docs/site/v2/DIRECTION.md, section 10.8): a contents page. One
 * ruled list of title, source and date; no cards, no drawing. The word count
 * beside each guide is counted from its own copy, so it cannot go stale.
 */
import NextLink from 'next/link'
import { getTranslations } from 'next-intl/server'
import { formatNumber } from '@/i18n/format'
import { GUIDE_WORDS, GUIDES } from '@/components/marketing/guides/guides'
import { say } from '@/components/marketing/site/rich'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import { Head, Lede, Section } from '@/components/marketing/site/type'
import '@/components/marketing/guides/guides.css'

const PATH = '/guides'

export const generateMetadata = () => pageMetadata('guides')

/** Words a reader reads in a guide: the answer, the rule, each section and the closing two sentences. */
function countWords(item: { answer: string; rule: string; handles: string; sections: Record<string, Record<string, string>> }): number {
  const text = [item.answer, item.rule, item.handles, ...Object.values(item.sections).flatMap((block) => Object.values(block))].join(' ')
  return text.replace(/<n>\d+<\/n>/g, '').split(/\s+/).filter(Boolean).length
}

export default async function GuidesPage() {
  const t = await getTranslations('marketing.guides.index')
  const items = await getTranslations('marketing.guides.items')
  return (
    <>
      <PageLd page="guides" />
      <Section className="ed-gi-open" labelledBy="guides-head" rule={false}>
        <Head as="h1" size="xl" id="guides-head">
          {t('title')}
        </Head>
        <Lede className="ed-gi-lede">
          <p>{say(t, 'lede', 'guides', GUIDE_WORDS)}</p>
        </Lede>
      </Section>
      <Section className="ed-gi-list" labelledBy="guides-list">
        <h2 id="guides-list" className="ed-sr">
          {t('label')}
        </h2>
        <ol className="ed-gi-rows">
          {GUIDES.map((guide, index) => {
            const raw = items.raw(guide.key as never) as Parameters<typeof countWords>[0]
            return (
              <li key={guide.slug} className="ed-gi-row">
                <span className="ed-gi-n ed-num">{formatNumber(index + 1)}</span>
                <NextLink className="ed-gi-title" href={`${PATH}/${guide.slug}`}>
                  {items(`${guide.key}.title`)}
                </NextLink>
                <span className="ed-gi-source">
                  <span className="ed-sr">{t('cols.source')}: </span>
                  {items(`${guide.key}.source`)}
                </span>
                <span className="ed-gi-date">
                  <span className="ed-sr">{t('cols.checked')}: </span>
                  <span>{GUIDE_WORDS.checked}</span>
                  <span>{t('words', { n: formatNumber(countWords(raw)) })}</span>
                </span>
              </li>
            )
          })}
        </ol>
        <p className="ed-gi-foot">{t('foot')}</p>
      </Section>
    </>
  )
}
