/**
 * Where a firm is licensed decides who supervises it (DG-001), and so which
 * pack applies. Drawn as the record the workspace keeps: the firm's row is
 * picked out and carries the real estate pack; the DIFC and ADGM rows name
 * their own supervisors and are not covered.
 */
import { cx, IndexTab } from '@identlayer/ui'
import { Check, Minus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'
import { bind, Graphic, type GraphicProps } from '../graphics/parts'

const ROWS = [
  { where: 'mainland', who: 'ministry', covered: true, mine: true },
  { where: 'freeZone', who: 'ministry', covered: true, mine: false },
  { where: 'difc', who: 'dfsa', covered: false, mine: false },
  { where: 'adgm', who: 'fsra', covered: false, mine: false },
] as const

export async function LicenceCard({ className, ...graphic }: GraphicProps) {
  const t = await getTranslations('marketing.realEstate.who.graphic')
  return (
    <Graphic name="licence" label={t('alt')} className={cx('re-licence', className)} {...graphic}>
      <div className="mk-card">
        <span className="mk-card-tab">
          <IndexTab sector="cobalt">{t('tab')}</IndexTab>
        </span>
        <div className="re-licence-face">
          <p className="text-card font-semibold text-ink">{DEMO.brokerage}</p>
          <p className="mt-0.5 text-label font-normal text-ink-2">{t('sub')}</p>
          <ul className="re-licence-rows">
            {ROWS.map((row, index) => (
              <li key={row.where} className={cx('re-licence-row mk-rise', row.mine && 'is-mine')} style={bind(`lr${Math.min(2, index)}`, { '--rise': '8px' })}>
                <span className="re-licence-radio" aria-hidden>
                  {row.mine ? <i className="mk-pop" style={bind('lsel')} /> : null}
                </span>
                <span className="re-licence-text">
                  <span className="re-licence-where">{t(row.where)}</span>
                  <span className="re-licence-who">{t(row.who)}</span>
                </span>
                {row.covered ? (
                  <span className={cx('re-licence-pack', row.mine && 'mk-fade')} style={row.mine ? bind('lpk') : undefined}>
                    <Check size={16} strokeWidth={1.75} />
                    {t('covered')}
                  </span>
                ) : (
                  <span className="re-licence-none">
                    <Minus size={16} strokeWidth={1.75} />
                    {t('notCovered')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Graphic>
  )
}
