/**
 * "When a report is due": the three Real Estate Activity Report triggers,
 * each in the words of the real estate pack (aeRealEstate.triggers), then the
 * demo deal showing cause and effect: the cash payment passes AED 55,000 and
 * the draft is made from the file. The draft is an officer's view, and the
 * picture says so.
 *
 * The trigger words are page text, not part of a picture: each small glyph
 * beside them is decoration and hidden from assistive technology.
 */
import { aeRealEstate, REAR_CASH_THRESHOLD_AED } from '@identlayer/core'
import { cx } from '@identlayer/ui'
import { ArrowLeftRight, FileText } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import type { CSSProperties } from 'react'
import { formatNumber } from '@/i18n/format'
import { PaymentsCard } from '../graphics/DealCards'
import { DEMO } from '../graphics/demo'
import { bind, Graphic, Mono, vars } from '../graphics/parts'
import { ReportDraft } from '../graphics/ReportDraft'
import { varsAt } from '../graphics/timelines'
import { styleOf } from '../motion/ease'
import { Reveal } from '../motion/Reveal'
import { Caption, Lead, Section } from '../site/parts'

type TriggerKey = 'rear_cash' | 'rear_virtual_asset_payment' | 'rear_virtual_asset_conversion'
const KEYS: readonly TriggerKey[] = ['rear_cash', 'rear_virtual_asset_payment', 'rear_virtual_asset_conversion']

/** The scale the cash meter is drawn on. The mark sits at the pack's threshold; the demo deal's cash fills to its own amount. */
const SCALE_MAX = 70_000
const CASH = 60_000

export async function ReportDue() {
  const t = await getTranslations('marketing.realEstate.report')
  const g = await getTranslations('marketing.graphics')
  const triggers = aeRealEstate.triggers
    .filter((trigger) => trigger.reportType === 'REAR')
    .map((trigger) => ({ trigger, key: trigger.id.replace('.', '_') as TriggerKey }))
    .filter(({ key }) => KEYS.includes(key))
  const mark = (REAR_CASH_THRESHOLD_AED / SCALE_MAX) * 100
  const glyph = (key: TriggerKey) => {
    if (key === 'rear_cash')
      return (
        <span className="re-glyph-meter" style={vars({ '--mark': `${mark}%` })}>
          <i className="re-glyph-track">
            <i className="re-glyph-fill mk-grow-x" style={bind('tg0', { '--to': String(CASH / SCALE_MAX) })} />
          </i>
          <i className="re-glyph-mark" />
          <b className="re-glyph-label">{t('glyph.threshold')}</b>
        </span>
      )
    if (key === 'rear_virtual_asset_payment')
      return (
        <span className="re-glyph-row mk-rise" style={bind('tg1', { '--rise': '10px' })}>
          <span>{t('glyph.asset')}</span>
          <span className="text-ink-2">{t('glyph.any')}</span>
        </span>
      )
    return (
      <span className="re-glyph-swap">
        <span className="re-glyph-chip mk-slide" style={bind('tg2', { '--shift': '10px' })}>
          {t('glyph.asset')}
        </span>
        <ArrowLeftRight size={18} strokeWidth={1.75} className="mk-fade text-cobalt-600" style={bind('tgx')} />
        <span className="re-glyph-chip mk-slide" style={bind('tg2', { '--shift': '-10px' })}>
          {t('glyph.aed')}
        </span>
      </span>
    )
  }
  return (
    <Section labelledBy="report-title" className="re-report">
      <div className="re-report-head">
        <Reveal>
          <h2 id="report-title" className="mk-h2">
            {t('title')}
          </h2>
        </Reveal>
        <Reveal step={1}>
          <Lead>{t('lead')}</Lead>
        </Reveal>
      </div>

      <div data-g="triggers" data-g-play="" style={styleOf(varsAt('triggers', 1)) as CSSProperties}>
        <ol className="re-triggers">
          {triggers.map(({ trigger, key }, index) => (
            <Reveal as="li" key={trigger.id} step={Math.min(3, index) as 0 | 1 | 2} className="re-trigger">
              <span className="re-trigger-glyph" aria-hidden>
                {glyph(key)}
              </span>
              <h3 className="re-trigger-title">{t(`triggers.${key}`)}</h3>
              <p className="re-trigger-text">{trigger.text}</p>
              {trigger.condition.kind === 'cash_total_at_least' ? null : <p className="re-trigger-tag">{t('noMinimum')}</p>}
            </Reveal>
          ))}
        </ol>
      </div>

      <Reveal className="re-cause-wrap">
        <Graphic name="rear" label={t('cause.alt')} play className="re-cause re-stage">
          <div className="re-cause-left">
            <div style={vars({ '--c': 'var(--pc, 1)', '--tab': 'var(--ptab, 1)' })}>
              <PaymentsCard inherit />
            </div>
            <div className="re-meter mk-rise" style={bind('mc')}>
              <div className="flex items-baseline justify-between gap-4 text-label">
                <span className="text-ink-2">{t('cause.meter')}</span>
                <Mono className="font-normal">AED {DEMO.cash}</Mono>
              </div>
              <div className="re-meter-scale" style={vars({ '--mark': `${mark}%`, '--to': String(CASH / SCALE_MAX) })}>
                <i className="re-meter-track">
                  <i className="re-meter-fill" />
                </i>
                <i className="re-meter-mark" />
                <span className="re-meter-zero">{t('cause.zero')}</span>
                <Mono className="re-meter-at">AED {formatNumber(REAR_CASH_THRESHOLD_AED)}</Mono>
              </div>
              <span className="re-meter-due">
                <FileText size={16} strokeWidth={1.75} />
                {t('cause.due')}
              </span>
            </div>
          </div>
          <i className={cx('re-cause-link')} />
          <div className="re-cause-right" style={vars({ '--c': 'var(--rc, 1)', '--tab': 'var(--rtab, 1)' })}>
            <ReportDraft inherit />
          </div>
        </Graphic>
        <Caption>{g('officerCaption')}</Caption>
      </Reveal>

      <div className="re-report-foot">
        <Reveal as="p" className="re-report-after">
          {t('after')}
        </Reveal>
        <Reveal as="ul" step={1} className="re-fine">
          <li>{t('never')}</li>
          <li>{t('deadline')}</li>
        </Reveal>
      </div>
    </Section>
  )
}
