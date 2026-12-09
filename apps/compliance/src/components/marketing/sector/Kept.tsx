/**
 * "Kept for at least five years": the file spine folds and is sealed with one
 * hash, beside the events that start the five years. The events are read from
 * the real estate pack's retention rule, word for word, so the page follows
 * the pack when the rule changes.
 */
import { aeRealEstate } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import { FileSpine } from '../graphics/FileSpine'
import { Reveal } from '../motion/Reveal'
import { Caption, Lead, Section } from '../site/parts'

export async function Kept() {
  const t = await getTranslations('marketing')
  const rule = aeRealEstate.retention
  return (
    <Section labelledBy="kept-title" className="re-kept">
      <div className="re-5-7">
        <div className="re-kept-text">
          <Reveal>
            <h2 id="kept-title" className="mk-h2">
              {t('realEstate.kept.title')}
            </h2>
            <Lead>{t('realEstate.kept.body')}</Lead>
          </Reveal>
          <Reveal as="ol" step={1} className="re-events" aria-label={t('realEstate.kept.listLabel')}>
            {(rule?.events ?? []).map((event, index) => (
              <li key={event.kind}>
                <i aria-hidden>{index + 1}</i>
                {event.text}
              </li>
            ))}
          </Reveal>
          {rule?.extension ? (
            <Reveal as="p" step={2} className="re-fine-p">
              {rule.extension.text}
            </Reveal>
          ) : null}
        </div>
        <Reveal step={1} className="re-kept-fig">
          <div className="re-stage re-kept-stage">
            <FileSpine play />
          </div>
          <Caption>{t('graphics.officerCaption')}</Caption>
        </Reveal>
      </div>
    </Section>
  )
}
