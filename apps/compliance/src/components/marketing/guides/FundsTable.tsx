/**
 * The source of funds guide's drawing: six sales and the two questions. The
 * first is asked on each of them (RE-030); the second only where the risk is
 * higher (RE-073), and the reason is written next to it.
 */
import { getTranslations } from 'next-intl/server'
import { formatNumber } from '@/i18n/format'
import { plain } from '../site/rich'
import { Figure, Mark } from './Figure'
import { GUIDE_WORDS, SALES } from './guides'

export async function FundsTable() {
  const t = await getTranslations('marketing.guides.items.funds.drawing')
  const w = (key: string, values: Record<string, string> = {}) => plain(t, key as never, { ...GUIDE_WORDS, ...values })
  return (
    <Figure label={w('label')} alt={w('alt')} className="ed-gfig-funds">
      <table className="ed-ftable">
        <thead>
          <tr>
            <th scope="col">{w('sale')}</th>
            <th scope="col">{w('buyer')}</th>
            <th scope="col" className="ed-ftable-q">{w('funds')}</th>
            <th scope="col" className="ed-ftable-q">{w('wealth')}</th>
          </tr>
        </thead>
        <tbody>
          {SALES.map((sale, index) => (
            <tr key={sale.buyer}>
              <td className="ed-ftable-n ed-num">{formatNumber(index + 1)}</td>
              <td>
                <p className="ed-ftable-name">{sale.buyer}</p>
                <p className="ed-ftable-kind">{w(`kinds.${sale.kind}`)}</p>
              </td>
              <td className="ed-ftable-yes" data-q={w('funds')}>
                <Mark kind="yes" />
                {w('asked')}
              </td>
              <td className={sale.wealth ? 'ed-ftable-yes' : 'ed-ftable-no'} data-q={w('wealth')}>
                <Mark kind={sale.wealth ? 'yes' : 'no'} />
                {sale.wealth ? w('why', { reason: w(`reasons.${sale.wealth}`) }) : w('notAsked')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Figure>
  )
}
