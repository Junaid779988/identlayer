/**
 * "Who the rules come from": who falls under the rules (ER-015), who
 * supervises them (DG-001, RE-009), and the licence record that decides which
 * pack applies.
 */
import { getTranslations } from 'next-intl/server'
import { Reveal } from '../motion/Reveal'
import { Caption, Section } from '../site/parts'
import { LicenceCard } from './LicenceCard'

export async function Who() {
  const t = await getTranslations('marketing.realEstate.who')
  return (
    <Section labelledBy="who-title" className="re-who">
      <div className="re-7-5">
        <div>
          <Reveal>
            <h2 id="who-title" className="mk-h2">
              {t('title')}
            </h2>
          </Reveal>
          <Reveal step={1} className="re-prose">
            <p className="re-prose-lead">{t('scope')}</p>
            <p>{t('supervisor')}</p>
            <p>{t('pack')}</p>
          </Reveal>
        </div>
        <Reveal step={2} className="re-who-fig">
          <LicenceCard play />
          <Caption>{t('graphic.caption')}</Caption>
        </Reveal>
      </div>
    </Section>
  )
}
