/**
 * The hero film's folder (docs/site/v2/DIRECTION.md, section 8): an ink
 * board with a tab, the cover sheet on the left and six sheets that land on
 * the stack on the right. Server component: every word is rendered here, and
 * FilmPlayer only moves what is already on the page.
 *
 * The server renders the first frame. Without script the style in
 * <noscript> shows the last frame, which reads as a still.
 */
import { getTranslations } from 'next-intl/server'
import type { CSSProperties, ReactNode } from 'react'
import { aed, DEMO } from '../graphics/demo'
import { chain, groups } from '../graphics/record'
import { plain } from '../site/rich'
import { CITE } from '../home/cite'
import { FILM, TIMES } from './film'
import { FilmPlayer } from './FilmPlayer'

const CHECK = ['identity', 'owners', 'funds', 'screening', 'decision', 'report'] as const

function Sheet({ index, tab, children }: { index: number; tab: string; children: ReactNode }) {
  return (
    <div className="ed-sheet" data-film-sheet="" style={{ '--i': index } as CSSProperties}>
      <div className="ed-sheet-tab">
        <span className="ed-vertical">{tab}</span>
      </div>
      <div className="ed-sheet-face">{children}</div>
    </div>
  )
}

function Rows({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <div className="ed-sheet-rows">
      {rows.map(([key, value]) => (
        <div key={key}>
          <span>{key}</span>
          <span>{value}</span>
        </div>
      ))}
    </div>
  )
}

function Meta({ time, children }: { time: string; children: ReactNode }) {
  return (
    <div className="ed-sheet-meta">
      <span>{time}</span>
      <span>{children}</span>
    </div>
  )
}

export async function Film() {
  const t = await getTranslations('marketing.home.film')
  const links = await chain(DEMO.spine)
  const root = links[links.length - 1]?.hash ?? ''
  const states = TIMES.map((_, index) => t(`states.s${index as 0}`))
  const captions = TIMES.map((_, index) => plain(t, `captions.s${index as 0}`, { line: CITE.line }))
  const tabs = CHECK.map((key) => t(`tabs.${key}`))
  const money = (amount: number) => t('aed', { amount: aed(amount) })

  return (
    <FilmPlayer
      times={[...TIMES]}
      states={states}
      captions={captions}
      chapters={tabs}
      who={plain(t, 'who')}
      words={{ pause: t('pause'), play: t('play'), again: t('again'), chapters: t('chapters') }}
    >
      <div className="ed-film" role="img" aria-label={plain(t, 'alt')} style={{ '--cash-share': DEMO.cash / DEMO.price } as CSSProperties}>
        <div className="ed-ftab" aria-hidden>
          <span>{DEMO.property}</span>
          <span className="ed-mono">{DEMO.file}</span>
        </div>
        <div className="ed-board" aria-hidden>
          <div className="ed-cover">
            <p className="ed-cover-kind">{t('kind')}</p>
            <p className="ed-cover-addr">
              {DEMO.building},
              <br />
              {DEMO.unit}
            </p>
            <dl>
              <dt>{t('price')}</dt>
              <dd className="ed-num">{money(DEMO.price)}</dd>
              <dt>{t('buyer')}</dt>
              <dd>{DEMO.buyer}</dd>
              <dt>{t('seller')}</dt>
              <dd>{DEMO.seller}</dd>
              <dt>{t('agent')}</dt>
              <dd>{plain(t, 'agentValue')}</dd>
              <dt>{t('officer')}</dt>
              <dd>{DEMO.officer}</dd>
            </dl>
            <div className="ed-cover-foot">
              <p className="ed-clock" data-film="clock">
                {TIMES[0]}
              </p>
              <p className="ed-status" data-film="status">
                {states[0]}
              </p>
            </div>
            <p className="ed-cover-fp" data-film="fp" style={{ visibility: 'hidden' }}>
              {t('fingerprint')} {groups(root, 4)} …
            </p>
          </div>
          <div className="ed-stack" data-film="stack">
            <div className="ed-empty" data-film="empty">
              {t('empty')}
            </div>
            <Sheet index={0} tab={tabs[0] ?? ''}>
              <Meta time={TIMES[1]}>{t('identity.meta')}</Meta>
              <p className="ed-sheet-big">{DEMO.buyer}</p>
              <Rows
                rows={[
                  [t('identity.company'), t('identity.verified')],
                  [t('identity.licence'), DEMO.licence],
                  [t('identity.signing'), DEMO.owners[0].name],
                ]}
              />
            </Sheet>
            <Sheet index={1} tab={tabs[1] ?? ''}>
              <Meta time={TIMES[2]}>{t('owners.meta')}</Meta>
              <p className="ed-sheet-big">{t('owners.title')}</p>
              <Rows
                rows={[
                  [DEMO.owners[0].name, `${DEMO.owners[0].share}%`],
                  [DEMO.owners[1].name, `${DEMO.owners[1].share}%`],
                  [plain(t, 'owners.through'), `${DEMO.holdingShare}%`],
                ]}
              />
              <p className="ed-sheet-note">{t('owners.note')}</p>
            </Sheet>
            <Sheet index={2} tab={tabs[2] ?? ''}>
              <Meta time={TIMES[3]}>{t('funds.meta')}</Meta>
              <p className="ed-sheet-big ed-num">{money(DEMO.price)}</p>
              <div className="ed-split">
                <i />
                <i className="ed-split-cash" />
              </div>
              <div className="ed-splitlab ed-num">
                <span>{t('funds.bank', { amount: aed(DEMO.bank) })}</span>
                <span>{t('funds.cash', { amount: aed(DEMO.cash) })}</span>
              </div>
              <p className="ed-sheet-note">{t('funds.note')}</p>
            </Sheet>
            <Sheet index={3} tab={tabs[3] ?? ''}>
              <Meta time={TIMES[4]}>{t('screening.meta')}</Meta>
              <p className="ed-sheet-big">{t('screening.title')}</p>
              <Rows rows={[DEMO.buyer, DEMO.holding, DEMO.owners[0].name, DEMO.owners[1].name].map((name) => [name, t('screening.row')] as const)} />
            </Sheet>
            <Sheet index={4} tab={tabs[4] ?? ''}>
              <Meta time={TIMES[5]}>{t('decision.meta')}</Meta>
              <p className="ed-sheet-big">{t('decision.title')}</p>
              <p className="ed-sheet-who">{t('decision.under')}</p>
              <p className="ed-sheet-big ed-sheet-name">
                <span className="ed-sign">{DEMO.officer}</span>
              </p>
              <p className="ed-sheet-note">{t('decision.note')}</p>
            </Sheet>
            <Sheet index={5} tab={tabs[5] ?? ''}>
              <Meta time={TIMES[6]}>{t('report.meta')}</Meta>
              <p className="ed-sheet-big">{t('report.title')}</p>
              <Rows
                rows={[
                  [t('report.type'), t('report.typeValue')],
                  [t('report.because'), t('report.becauseValue', { amount: aed(DEMO.cash) })],
                  [t('report.files'), plain(t, 'report.filesValue')],
                ]}
              />
              <p className="ed-sheet-note">{t('report.note')}</p>
            </Sheet>
          </div>
        </div>
      </div>
      <noscript>
        <style>{`.ed-sheet{visibility:visible!important;transform:none!important}.ed-empty{visibility:hidden}.ed-cover-fp{visibility:visible!important}`}</style>
      </noscript>
    </FilmPlayer>
  )
}

export const FILM_SECONDS = FILM.duration
