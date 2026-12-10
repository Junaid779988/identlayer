/**
 * What an inspector sees (docs/site/v2/DIRECTION.md, section 10.4). The
 * record as paper slips on the page's one ink section, with its one scroll
 * moment; what a fingerprint cannot do; what is in the file; the rest of the
 * programme, which identlayer keeps (M8) and exports with the deal files as
 * the inspection pack (M7, packages/core/src/platform/inspection.ts). Static:
 * the slips are the only client code.
 *
 * Every claim about fingerprints is what packages/core does:
 * platform/events.ts (the chain, verifyChain, and why only an outside anchor
 * catches a chain rebuilt from scratch) and platform/manifest.ts (an issued
 * file is read again and refused on any difference).
 */
import { getTranslations } from 'next-intl/server'
import { DEMO } from '@/components/marketing/graphics/demo'
import { chain, compare } from '@/components/marketing/graphics/record'
import { Slips } from '@/components/marketing/inspection/Slips'
import { Closing } from '@/components/marketing/site/Closing'
import { ROUTES } from '@/components/marketing/site/links'
import { plain, say } from '@/components/marketing/site/rich'
import { Body, Head, Lede, Notes, Section } from '@/components/marketing/site/type'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/inspection/inspection.css'

export const generateMetadata = () => pageMetadata('inspection')

const CONTENTS = ['deal', 'checks', 'screening', 'decisions', 'reports', 'access'] as const

export default async function InspectionPage() {
  const t = await getTranslations('marketing.inspection')
  const { row, time } = DEMO.tamper
  const changed = DEMO.spine.map((entry, index) => (index === row ? { ...entry, time } : entry))
  const written = await chain(DEMO.spine)
  const now = await chain(changed)
  return (
    <>
      <PageLd page="inspection" />
      <Section className="ed-in-top" labelledBy="in-head" rule={false}>
        <Head as="h1" id="in-head">
          {t('title')}
        </Head>
        <Lede>
          <p>{t('standfirst')}</p>
        </Lede>
      </Section>

      <section className="ed-in-record" aria-label={plain(t, 'slips.label')}>
        <Slips
          entries={changed}
          written={written}
          now={now}
          checks={compare(written, now)}
          words={{
            label: plain(t, 'slips.label'),
            alt: plain(t, 'slips.alt'),
            entry: t('slips.entry', { n: '{n}' }),
            prev: t('slips.prev'),
            hash: t('slips.hash'),
            again: t('slips.again'),
            waiting: t('slips.waiting'),
            captions: { checking: t('slips.checking'), broken: t('slips.broken') },
            checks: { matches: t('slips.checks.matches'), changed: t('slips.checks.changed'), unproven: t('slips.checks.unproven') },
          }}
        />
        <div className="ed-wrap ed-grid">
          <Body>
            <p>{t('slips.p1')}</p>
            <p>{t('slips.p2')}</p>
          </Body>
          <div className="ed-notes">
            <p>{t('slips.note')}</p>
          </div>
        </div>
      </section>

      <Section className="ed-in-cannot" labelledBy="in-cannot">
        <Head id="in-cannot" size="xl">
          {t('cannot.title')}
        </Head>
        <Lede>
          <p>{t('cannot.p1')}</p>
          <p>{t('cannot.p2')}</p>
        </Lede>
      </Section>

      <Section className="ed-in-contents" labelledBy="in-contents">
        <Head id="in-contents" size="xl">
          {t('contents.title')}
        </Head>
        <Body>
          <p>{t('contents.lede')}</p>
        </Body>
        <ol className="ed-in-list">
          {CONTENTS.map((key, index) => (
            <li key={key}>
              <span className="ed-mono">{String(index + 1).padStart(2, '0')}</span>
              <span className="ed-in-list-what">{t(`contents.rows.${key}`)}</span>
              <span className="ed-in-list-note">{plain(t, `contents.rows.${key}Note`)}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section className="ed-in-programme" labelledBy="in-programme">
        <Head id="in-programme" size="xl">
          {t('programme.title')}
        </Head>
        <Notes scope="programme" notes={(['1', '2', '3'] as const).map((n) => ({ n, text: say(t, `programme.notes.n${n}`, 'programme') }))} />
        <Lede>
          <p>{say(t, 'programme.p1', 'programme')}</p>
        </Lede>
      </Section>

      <Closing />
    </>
  )
}
