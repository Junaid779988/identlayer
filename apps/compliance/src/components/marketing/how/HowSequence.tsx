/**
 * The centrepiece of "How it works": three chapters scroll past on the
 * leading side while one stage stays pinned on the trailing side.
 *
 * Chapter 1, the agent and the buyer: "Send buyer link" is pressed, the link
 * travels to the buyer's phone, the phone fills. Chapter 2, the officer's
 * view: the buyer file runs its four checks and the file spine records each
 * one with its hash. Chapter 3: the risk and its reasons, the decision card,
 * the press, "Cleared", and the decision and the report draft on the spine.
 *
 * All of it is one timeline (`howAt` in graphics/timelines-pages.ts) driven
 * by ScrollSequence. Each graphic reads its own prefixed variables through
 * its slot (inner/slot.ts). Under 1280 px there is no room for the stage
 * beside the words, so it is hidden and each chapter carries its own picture,
 * which plays once when it scrolls into view.
 */
import { getTranslations } from 'next-intl/server'
import type { CSSProperties } from 'react'
import { BuyerFile } from '../graphics/BuyerFile'
import { FileSpine } from '../graphics/FileSpine'
import { Caption } from '../site/parts'
import { PhoneView } from '../graphics/PhoneView'
import { buyerFileAt, phoneAt, spineAt, varsAt } from '../graphics/timelines'
import { styleOf } from '../motion/ease'
import { ScrollSequence } from '../motion/ScrollSequence'
import { slotStyle } from '../inner/slot'
import { AgentCard } from './AgentCard'

const CHAPTERS = ['link', 'checks', 'decide'] as const

/** The finished frame of each slot, used as the fallback when no variable has been written. */
const FILE_END = buyerFileAt(12.6)
const SPINE_END = spineAt(3, {}, [1.42, 1.56, 1.75, 1.89, 2.05, 2.7, 2.83], 99)
const PHONE_END = phoneAt(1.3)
/** The moment in the buyer file's own timeline when the decision card has risen and waits for the officer. */
const DECISION_WAITING = 10.7 / 13.6

/** The link the agent sends, drawn from the button to the phone. */
const LINK_PATH = 'M 318 357 C 384 357, 396 264, 460 264'

export async function HowSequence() {
  const t = await getTranslations('marketing.how')
  const g = await getTranslations('marketing.graphics')
  const agentDone = { '--hpress': '0', '--hsent': '1' } as CSSProperties

  const inline = {
    link: (
      <div className="mk-how-pics mk-how-pics-pair">
        <figure>
          <AgentCard className="mk-how-agent-inline" />
          <Caption>{g('agentCaption')}</Caption>
        </figure>
        <figure>
          <PhoneView play />
          <Caption>{g('buyerCaption')}</Caption>
        </figure>
      </div>
    ),
    checks: (
      <figure className="mk-how-pics">
        <FileSpine play className="mk-how-spine-inline" />
        <Caption>{g('officerCaption')}</Caption>
      </figure>
    ),
    decide: (
      <figure className="mk-how-pics">
        <BuyerFile decision progress={DECISION_WAITING} className="mk-how-file-inline" />
        <Caption>{g('officerCaption')}</Caption>
      </figure>
    ),
  }

  return (
    <ScrollSequence name="how" steps={3} labelledBy="how-seq-title" className="mk-how" style={styleOf(varsAt('how', 1 / 3)) as CSSProperties}>
      <h2 id="how-seq-title" className="sr-only">
        {t('seqLabel')}
      </h2>
      <div className="mk-wrap mk-how-in">
        <div className="mk-how-stage-wrap" data-seq-stage>
          <div className="mk-how-stage" role="img" aria-label={t('seqAlt')}>
            <div aria-hidden className="mk-how-scene mk-how-a">
              <figure className="mk-how-agent">
                <AgentCard />
                <figcaption className="mk-caption">{g('agentCaption')}</figcaption>
              </figure>
              <svg className="mk-how-link" viewBox="0 0 744 560" fill="none">
                <path d={LINK_PATH} pathLength={1} className="mk-how-link-path" />
                <circle r="4.5" className="mk-how-link-dot" style={{ offsetPath: `path('${LINK_PATH}')` }} />
              </svg>
              <figure className="mk-how-phone" style={slotStyle('ph', PHONE_END)}>
                <PhoneView inherit />
                <figcaption className="mk-caption">{g('buyerCaption')}</figcaption>
              </figure>
            </div>
            <div aria-hidden className="mk-how-scene mk-how-b">
              <div className="mk-how-file" style={slotStyle('bf', FILE_END)}>
                <BuyerFile inherit decision />
              </div>
              <div className="mk-how-spine" style={slotStyle('sp', SPINE_END)}>
                <FileSpine inherit />
              </div>
              <p className="mk-caption mk-how-cap">{g('officerCaption')}</p>
            </div>
          </div>
        </div>
        <ol className="mk-how-chapters">
          {CHAPTERS.map((key, index) => (
            <li key={key} id={`step-${index + 1}`} className="mk-how-ch" data-seq-chapter>
              <div className="mk-how-words" style={key === 'link' ? agentDone : undefined}>
                <p className="mk-j-step">
                  <i>{index + 1}</i>
                  {t('stepWord', { n: String(index + 1) })}
                </p>
                <h3 className="mk-how-title">{t(`${key}.title`)}</h3>
                <p className="mk-how-body">{t(`${key}.body`)}</p>
                <div className="mk-how-inline">{inline[key]}</div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </ScrollSequence>
  )
}
