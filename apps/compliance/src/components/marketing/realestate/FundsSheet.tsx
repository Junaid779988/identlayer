/**
 * Chapter 3's drawing: the funds sheet for unit 1804. The price as a large
 * figure, then one bar at true proportion, bank in ink and the cash as the
 * sliver it is (1.7% of the price), then the payments as ruled rows.
 */
import { getTranslations } from 'next-intl/server'
import { aed, DEMO } from '../graphics/demo'
import { plain } from '../site/rich'
import { Label } from '../site/type'
import { Sheet } from './Sheet'

export async function FundsSheet() {
  const t = await getTranslations('marketing.realEstate.funds')
  const [one, two] = DEMO.cashPayments
  const cashShare = DEMO.cash / DEMO.price
  const rows = [
    { what: t('bankRow'), amount: DEMO.bank },
    { what: t('cashOneRow'), amount: one },
    { what: t('cashTwoRow'), amount: two },
  ]
  return (
    <figure className="ed-rfig ed-rfig-funds" role="img" aria-label={plain(t, 'alt')}>
      <Label>{plain(t, 'label')}</Label>
      <Sheet tab={t('sheet')} slot={2} title={t('sheet')} meta={t('sent')}>
        <div aria-hidden>
          <p className="ed-rfunds-price">
            <small>{t('price')}</small>
            <span>
              {t('aed')} {aed(DEMO.price)}
            </span>
          </p>
          <div className="ed-rfunds-bar" style={{ '--cash': cashShare } as React.CSSProperties}>
            <i className="ed-rfunds-bank" />
            <i className="ed-rfunds-cash" />
          </div>
          <div className="ed-rfunds-keys">
            <p>
              {t('bankKey')} <b className="ed-mono">{aed(DEMO.bank)}</b>
            </p>
            <p>
              {t('cashKey')} <b className="ed-mono">{aed(DEMO.cash)}</b>
            </p>
          </div>
          <ul className="ed-rrows">
            {rows.map((row) => (
              <li key={row.what}>
                <span>{row.what}</span>
                <span className="ed-mono">
                  {t('aed')} {aed(row.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Sheet>
    </figure>
  )
}
