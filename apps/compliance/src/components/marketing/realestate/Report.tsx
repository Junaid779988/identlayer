/**
 * Chapter 5, "When a payment means a report.", with the page's one scroll
 * moment. The line comes from the real estate pack. The chapter links the
 * two guides on what follows a suspicion: tipping off, and STR and SAR
 * (guides.ts, each traced to its rows of the regulatory map).
 */
import { REAR_CASH_THRESHOLD_AED } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import { aed, DEMO } from '../graphics/demo'
import { plain } from '../site/rich'
import { Chapter } from './Chapter'
import { ReportLines } from './ReportLines'

/** The same scale as the home page's cash line: AED 0 to 80,000, ticked every 20,000. */
const SCALE_MAX = 80_000
const TICK = 20_000

export async function Report() {
  const t = await getTranslations('marketing.realEstate.report')
  const f = await getTranslations('marketing.realEstate.funds')
  const [one, two] = DEMO.cashPayments
  return (
    <Chapter id="report" notes={['7']} guides={['tipping', 'suspicion']} className="ed-ch-report">
      <ReportLines
        payments={[one, two]}
        line={REAR_CASH_THRESHOLD_AED}
        max={SCALE_MAX}
        words={{
          alt: plain(t, 'alt'),
          lines: { cash: t('lines.cash'), paid: t('lines.paid'), converted: t('lines.converted') },
          at: plain(t, 'at'),
          any: t('any'),
          zero: t('zero'),
          crossed: t('crossed'),
          aed: f('aed'),
          caps: { zero: plain(t, 'caps.zero'), below: plain(t, 'caps.below'), over: plain(t, 'caps.over') },
          ticks: Array.from({ length: SCALE_MAX / TICK + 1 }, (_, index) => aed(index * TICK)),
        }}
      />
    </Chapter>
  )
}
