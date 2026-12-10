/**
 * "AED 55,000 in cash is a line." The copy, its two footnotes, then the
 * page's one scroll moment. The line comes from the real estate pack.
 */
import { ICON_SIZE } from '@identlayer/ui'
import { REAR_CASH_THRESHOLD_AED } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import { CashMoment } from '../graphics/CashMoment'
import { aed, DEMO } from '../graphics/demo'
import { plain, say } from '../site/rich'
import { Body, Head, Notes, Section } from '../site/type'

/** The bar runs from AED 0 to 80,000, ticked every 20,000: room past the line for the second payment to land. */
const SCALE_MAX = 80_000
const TICK = 20_000

export async function Cash() {
  const t = await getTranslations('marketing.home.cash')
  const ticks = Array.from({ length: SCALE_MAX / TICK + 1 }, (_, index) => aed(index * TICK))
  const [one, two] = DEMO.cashPayments
  return (
    <section id="cash" className="ed-sec ed-cash" aria-labelledby="cash-head">
      <div className="ed-wrap ed-grid">
        <div className="ed-rule" aria-hidden />
        <Head id="cash-head">{say(t, 'title')}</Head>
        <Body>
          <p>{say(t, 'p1', 'cash')}</p>
          <p>{say(t, 'p2', 'cash')}</p>
        </Body>
        <Notes scope="cash" notes={(['5', '6'] as const).map((n) => ({ n, text: say(t, `notes.n${n}`, 'cash') }))} />
      </div>
      <CashMoment
        payments={[one, two]}
        line={REAR_CASH_THRESHOLD_AED}
        max={SCALE_MAX}
        words={{
          alt: plain(t, 'alt'),
          aed: t('aed'),
          captions: { zero: t('capZero'), below: t('capBelow'), over: t('capOver') },
          first: t('first'),
          second: t('second'),
          amounts: [t('amount', { amount: aed(one) }), t('amount', { amount: aed(two) })],
          line: plain(t, 'line'),
          lineNote: t('lineNote'),
          ticks,
          officerSees: plain(t, 'officerSees'),
          cashOnSale: t('cashOnSale'),
          none: t('none'),
          below: t('belowValue', { amount: '{amount}' }),
          over: t('overValue', { amount: '{amount}' }),
          agentSees: plain(t, 'agentSees'),
        }}
        draft={
          <>
            <p className="ed-paper-k">{t('draftAt')}</p>
            <p className="ed-paper-t">{t('draftTitle')}</p>
            <div className="ed-paper-rows">
              <div>
                <span>{t('property')}</span>
                <span>{DEMO.property}</span>
              </div>
              <div>
                <span>{t('cash')}</span>
                <span className="ed-num">{t('cashValue', { amount: aed(DEMO.cash) })}</span>
              </div>
              <div>
                <span>{t('buyer')}</span>
                <span>{DEMO.buyer}</span>
              </div>
              <div>
                <span>{t('files')}</span>
                <span>{plain(t, 'filesValue')}</span>
              </div>
            </div>
          </>
        }
        agent={
          <>
            <div className="ed-agentrow">
              <div>
                <b>{DEMO.property}</b>
                <small>{DEMO.buyer}</small>
              </div>
              <span className="ed-st">
                <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                {t('withCompliance')}
              </span>
            </div>
            <p className="ed-view-fine">{t('never')}</p>
          </>
        }
      />
    </section>
  )
}
