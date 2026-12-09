/**
 * The hero film (docs/site/DIRECTION.md, section 7): one buyer file from the
 * first link to the sealed record, in three chapters, Checked, Drafted, Kept.
 *
 * Server component. It renders the real graphics with `inherit`, so they read
 * their variables from the slot around them, and it writes `filmAt(POSTER_T)`
 * into those slots. That is the frame shown before script runs, with script
 * off, and with reduced motion: the file cleared, the report drafted, the
 * spine folded and sealed. FilmPlayer then drives the same variables in time.
 *
 * Laid out at 1060 x 512 and scaled to the stage. Under 1024 px it is a camera
 * on one 440 px column at a time. Officer's view: always captioned so.
 */
import { getTranslations } from 'next-intl/server'
import type { CSSProperties, ReactNode } from 'react'
import { BuyerFile } from '../graphics/BuyerFile'
import { DealCard, PaymentsCard } from '../graphics/DealCards'
import { FileSpine } from '../graphics/FileSpine'
import { ReportDraft } from '../graphics/ReportDraft'
import { styleOf } from '../motion/ease'
import { FilmPlayer } from './FilmPlayer'
import { filmAt, POSTER_T, type FilmSlot } from './timeline'

function Slot({ name, vars, className, children }: { name: Exclude<FilmSlot, 'root'>; vars: Record<string, string>; className?: string; children: ReactNode }) {
  return (
    <div data-slot={name} className={className} style={vars as CSSProperties}>
      {children}
    </div>
  )
}

export async function HeroFilm() {
  const t = await getTranslations('marketing.hero')
  const frame = filmAt(POSTER_T)
  const s = (slot: FilmSlot) => styleOf(frame[slot])
  return (
    <FilmPlayer
      rootVars={s('root')}
      labels={{ chapters: [t('checked'), t('drafted'), t('kept')], legend: t('legend'), pause: t('pause'), play: t('play'), caption: t('caption') }}
    >
      <div className="mk-film" role="img" aria-label={t('filmAlt')}>
        <div className="mk-cam" aria-hidden>
          <div className="mk-col mk-col-l">
            <Slot name="deal" vars={s('deal')} className="mk-lc mk-lc-deal">
              <DealCard inherit />
            </Slot>
            <Slot name="pay" vars={s('pay')} className="mk-lc mk-lc-pay">
              <PaymentsCard inherit />
            </Slot>
            <Slot name="report" vars={s('report')} className="mk-lc mk-lc-rep">
              <ReportDraft inherit size="small" />
            </Slot>
          </div>
          <div className="mk-col mk-col-c">
            <Slot name="file" vars={s('file')}>
              <BuyerFile inherit decision />
            </Slot>
          </div>
          <div className="mk-col mk-col-s">
            <Slot name="spine" vars={s('spine')}>
              <FileSpine inherit />
            </Slot>
          </div>
        </div>
      </div>
    </FilmPlayer>
  )
}
