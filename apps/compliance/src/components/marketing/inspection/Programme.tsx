/**
 * "The rest of the programme": what an inspection also looks at, each with
 * whether identlayer holds it today. Sources: DG-083 (officer approval),
 * DG-343 (retention), DG-152 (business-wide risk assessment), DG-168
 * (policies). Status read from the build on 9 December 2026: officer approval
 * (`officerApprovals`, decisions closed until it is on record) and retention
 * (`recomputeRetention`) exist; the risk assessment and policies do not.
 */
import { getTranslations } from 'next-intl/server'
import { Status } from '../inner/Status'
import { Reveal } from '../motion/Reveal'
import { Lead, Section } from '../site/parts'

const ROWS = [
  { key: 'officer', done: true },
  { key: 'kept', done: true },
  { key: 'assessment', done: false },
  { key: 'policies', done: false },
] as const

export async function Programme() {
  const t = await getTranslations('marketing')
  return (
    <Section tone="mist" labelledBy="programme-title" innerClassName="mk-7-5 mk-prog">
      <div>
        <Reveal>
          <h2 id="programme-title" className="mk-h2">
            {t('inspection.programme.title')}
          </h2>
        </Reveal>
        <Reveal step={1}>
          <Lead>{t('inspection.programme.lead')}</Lead>
        </Reveal>
      </div>
      <ul className="mk-prog-list">
        {ROWS.map((row, index) => (
          <Reveal as="li" key={row.key} step={Math.min(3, index) as 0 | 1 | 2 | 3} className="mk-prog-row">
            <h3>{t(`inspection.programme.${row.key}.title`)}</h3>
            <p>{t(`inspection.programme.${row.key}.body`)}</p>
            <Status done={row.done} label={row.done ? t('inner.inProduct') : t('inner.notYet')} />
          </Reveal>
        ))}
      </ul>
    </Section>
  )
}
