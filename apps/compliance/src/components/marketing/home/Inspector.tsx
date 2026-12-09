/**
 * "What an inspector sees", in short: the inspection pack plays in as it
 * scrolls into view (rows arrive, each one is matched, the record hash is
 * typed), then the three facts that make the record worth trusting.
 */
import { getTranslations } from 'next-intl/server'
import { InspectionPack } from '../graphics/InspectionPack'
import { Reveal } from '../motion/Reveal'
import { ArrowLink, Caption, Lead, Section } from '../site/parts'
import { Facts } from '../site/Facts'

export async function Inspector() {
  const t = await getTranslations('marketing')
  return (
    <Section labelledBy="inspector-title" className="mk-inspector">
      <div className="mk-col-7">
        <Reveal>
          <h2 id="inspector-title" className="mk-h2">
            {t('inspector.title')}
          </h2>
        </Reveal>
        <Reveal step={1}>
          <Lead>{t('inspector.body')}</Lead>
        </Reveal>
      </div>
      <Reveal step={1} className="mk-inspector-pack">
        <InspectionPack play />
        <Caption>{t('graphics.officerCaption')}</Caption>
      </Reveal>
      <Facts
        items={(['append', 'kept', 'officer'] as const).map((key) => ({ title: t(`inspector.${key}.title`), body: t(`inspector.${key}.body`) }))}
      />
      <Reveal className="mk-after">
        <ArrowLink href="/inspection">{t('inspector.more')}</ArrowLink>
      </Reveal>
    </Section>
  )
}
