/**
 * "How it works" on the home page: the pinned journey (DIRECTION.md, section 5).
 *
 * One set of cards, four layouts: the buyer file arriving, the deal, the
 * report draft, the inspection pack. Three chapters scroll past on the
 * leading side; the stage stays pinned on the trailing side (on top under
 * 900 px) and the cards travel between layouts as the reader scrolls. The
 * poses live in graphics/timelines.ts (`journeyAt`), the motion in
 * ScrollSequence, the look in marketing.css (`.mk-journey`).
 *
 * The stage is one picture with one name; the chapters carry the words.
 */
import { getTranslations } from 'next-intl/server'
import type { CSSProperties } from 'react'
import { DealCard, OutcomeCard, PartyCard, PaymentsCard } from '../graphics/DealCards'
import { InspectionPack } from '../graphics/InspectionPack'
import { ReportDraft } from '../graphics/ReportDraft'
import { varsAt } from '../graphics/timelines'
import { styleOf } from '../motion/ease'
import { ScrollSequence } from '../motion/ScrollSequence'
import { ArrowLink } from '../site/parts'

const CHAPTERS = ['deal', 'report', 'record'] as const

/** The pack reads `--v` and `--m` for its rows; in the journey those are `--pv` and `--pm`, because the report uses `--v`. */
const PACK_VARS = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [[`--v${i}`, `var(--pv${i})`], [`--m${i}`, `var(--pm${i})`]]).flat()) as CSSProperties

export async function Journey() {
  const t = await getTranslations('marketing.journey')
  const g = await getTranslations('marketing.graphics')
  return (
    <ScrollSequence name="journey" steps={3} id="how" labelledBy="journey-title" className="mk-journey mk-mist" style={styleOf(varsAt('journey', 1 / 3)) as CSSProperties}>
      <h2 id="journey-title" className="sr-only">
        {t('label')}
      </h2>
      <div className="mk-wrap mk-j-in">
        <div className="mk-j-stage-wrap mk-seq-stage" data-seq-stage>
          <div className="mk-j-stage" role="img" aria-label={t('alt')}>
            <div aria-hidden>
              <div className="mk-jc mk-j-full" data-j="d">
                <DealCard inherit status parties={false} />
              </div>
              <div className="mk-jc mk-j-half" data-j="b">
                <PartyCard role="buyer" className="h-full" />
              </div>
              <div className="mk-jc mk-j-half" data-j="s">
                <PartyCard role="seller" className="h-full" />
              </div>
              <div className="mk-jc mk-j-half" data-j="p">
                <PaymentsCard inherit />
              </div>
              <div className="mk-jc mk-j-half" data-j="o">
                <OutcomeCard />
              </div>
              <div className="mk-jc mk-j-full" data-j="r">
                <ReportDraft inherit />
              </div>
              <div className="mk-jc mk-j-full" data-j="k" style={PACK_VARS}>
                <InspectionPack inherit layout="stack" />
              </div>
            </div>
            <p className="mk-j-cap">{g('officerCaption')}</p>
          </div>
          <i className="mk-j-fade" aria-hidden />
        </div>
        <ol className="mk-j-chapters">
          {CHAPTERS.map((key, index) => (
            <li key={key} className="mk-j-ch" data-seq-chapter>
              <p className="mk-j-step">
                <i>{index + 1}</i>
                {t(`${key}.step`)}
              </p>
              <h3 className="mk-j-title">{t(`${key}.title`)}</h3>
              <p className="mk-j-body">{t(`${key}.body`)}</p>
              {key === 'record' ? <ArrowLink href="/how-it-works" className="mk-j-more">{t('more')}</ArrowLink> : null}
            </li>
          ))}
        </ol>
      </div>
    </ScrollSequence>
  )
}
