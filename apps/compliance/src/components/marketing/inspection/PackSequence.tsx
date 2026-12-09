/**
 * "What an inspector sees", the centrepiece: the inspection pack assembled
 * as the reader goes through its six parts. Each part's words are a chapter;
 * as a chapter is centred, its row lands in the pinned pack, is matched
 * against its hash and is picked out. The seventh chapter is the record hash,
 * which types itself over all six (`packSeqAt` in graphics/timelines-pages.ts).
 *
 * Under 1280 px there is no room for the pack beside the words: the pinned
 * stage is hidden, the pack plays once above the list, and the list reads as
 * plain rows.
 */
import { Box } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import type { CSSProperties } from 'react'
import { DEMO } from '../graphics/demo'
import { InspectionPack } from '../graphics/InspectionPack'
import { varsAt } from '../graphics/timelines'
import { styleOf } from '../motion/ease'
import { Reveal } from '../motion/Reveal'
import { ScrollSequence } from '../motion/ScrollSequence'
import { Caption, Lead } from '../site/parts'

export async function PackSequence() {
  const t = await getTranslations('marketing.inspection.pack')
  const g = await getTranslations('marketing.graphics')
  const chapters = [
    ...DEMO.pack.map((row, index) => ({ key: row.key, step: t('partWord', { n: String(index + 1) }), title: g(`pack.rows.${row.key}.title`), body: t(`rows.${row.key}`), hash: row.hash })),
    { key: 'hash', step: t('lastWord'), title: t('hash.title'), body: t('hash.body'), hash: null },
  ]
  return (
    <ScrollSequence name="packSeq" steps={7} labelledBy="pack-title" className="mk-ps" style={styleOf(varsAt('packSeq', 1)) as CSSProperties}>
      <div className="mk-wrap mk-ps-head">
        <Reveal>
          <h2 id="pack-title" className="mk-h2">
            {t('title')}
          </h2>
        </Reveal>
        <Reveal step={1}>
          <Lead>{t('lead')}</Lead>
        </Reveal>
        <Reveal step={2} className="mk-ps-inline">
          <InspectionPack play />
          <Caption>{g('officerCaption')}</Caption>
        </Reveal>
      </div>
      <div className="mk-wrap mk-ps-in">
        <div className="mk-ps-stage-wrap" data-seq-stage>
          <div className="mk-ps-stage">
            <InspectionPack inherit layout="tall" />
            <Caption>{g('officerCaption')}</Caption>
          </div>
        </div>
        <ol className="mk-ps-chapters">
          {chapters.map((chapter, index) => (
            <li key={chapter.key} className="mk-ps-ch" data-seq-chapter>
              <div className="mk-ps-words">
                <p className="mk-ps-step">
                  <i aria-hidden>{index < 6 ? index + 1 : <Box size={14} strokeWidth={1.75} />}</i>
                  {chapter.step}
                </p>
                <h3 className="mk-ps-title">{chapter.title}</h3>
                <p className="mk-ps-body">{chapter.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </ScrollSequence>
  )
}
