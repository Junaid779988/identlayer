/**
 * "Compliance work is files." The one two-tone heading on the site, then the
 * three things the product holds to, each with a file glyph whose mark draws
 * in as it arrives.
 */
import { getTranslations } from 'next-intl/server'
import { Reveal } from '../motion/Reveal'
import { Section } from '../site/parts'

/** A small file: the sheet, its tab, and a mark that draws. */
function Glyph({ mark }: { mark: string }) {
  return (
    <svg viewBox="0 0 40 40" width="40" height="40" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mk-glyph">
      <rect x="1" y="9" width="38" height="30" rx="8" fill="var(--cobalt-50)" />
      <path d="M7 9V5a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v4z" fill="var(--cobalt-100)" />
      <path className="mk-glyph-mark" pathLength={1} d={mark} stroke="var(--cobalt-600)" strokeWidth="2.25" />
    </svg>
  )
}

const MARKS = {
  /* a decision: a check */
  decide: 'm12.5 24.5 5 5L28 18.5',
  /* a rule: lines of text, the last one short */
  rule: 'M11 19h18M11 25h18M11 31h10',
  /* a record: a spine with entries */
  record: 'M13 17v14M13 19h6M13 25h11M13 31h15',
} as const

export async function Statement() {
  const t = await getTranslations('marketing.statement')
  const points = (['decide', 'rule', 'record'] as const).map((key) => ({ key, title: t(`${key}.title`), body: t(`${key}.body`) }))
  return (
    <Section labelledBy="statement-title" className="mk-statement">
      <Reveal>
        <h2 id="statement-title" className="mk-statement-title">
          {t('lead')} <span className="mk-quiet">{t('rest')}</span>
        </h2>
      </Reveal>
      <ul className="mk-tenets">
        {points.map((point, index) => (
          <Reveal as="li" key={point.key} step={index as 0 | 1 | 2} className="mk-tenet">
            <Glyph mark={MARKS[point.key]} />
            <h3>{point.title}</h3>
            <p>{point.body}</p>
          </Reveal>
        ))}
      </ul>
    </Section>
  )
}
