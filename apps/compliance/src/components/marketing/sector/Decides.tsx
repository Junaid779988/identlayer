/**
 * "Your officer decides": the buyer file at the officer's moment. The risk
 * and its reasons, the decision card, the press of "Record decision", and
 * only then "Cleared" and the toast. Played once on view (timeline `decide`);
 * the finished picture keeps the toast showing, so a still says what happened.
 */
import { getTranslations } from 'next-intl/server'
import { BuyerFile } from '../graphics/BuyerFile'
import { Reveal } from '../motion/Reveal'
import { Caption, Lead, Section } from '../site/parts'

export async function Decides() {
  const t = await getTranslations('marketing')
  return (
    <Section tone="mist" labelledBy="decide-title" className="re-decide">
      <div className="re-7-5">
        <Reveal className="re-decide-text">
          <h2 id="decide-title" className="mk-h2">
            {t('realEstate.decide.title')}
          </h2>
          <Lead>{t('realEstate.decide.body')}</Lead>
        </Reveal>
        <Reveal step={1} className="re-decide-fig">
          <div className="re-stage re-decide-stage">
            <BuyerFile timeline="decide" decision play />
          </div>
          <Caption>{t('graphics.officerCaption')}</Caption>
        </Reveal>
      </div>
    </Section>
  )
}
