/**
 * Who can see what, as a real table (docs/DATA.md, "Who can see what").
 * Rows are people, columns are the kinds of information. The four officer-only
 * columns are the ones agents, buyers, sellers and developers never reach.
 * Under 768 px each row becomes a small card and each cell names its column.
 */
import { cx } from '@identlayer/ui'
import { Check, Minus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'

const ROWS = [
  { key: 'officer', sees: true },
  { key: 'owner', sees: true },
  { key: 'agent', sees: false },
  { key: 'party', sees: false },
  { key: 'developer', sees: false },
] as const
const ONLY = ['matches', 'reasons', 'wording', 'reports'] as const

export async function AccessTable() {
  const t = await getTranslations('marketing.securityPage.access')
  return (
    <div className="mk-at-wrap">
      <table className="mk-at">
        <caption className="sr-only">{t('alt')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('person')}</th>
            <th scope="col">{t('cols.deals')}</th>
            {ONLY.map((col) => (
              <th key={col} scope="col" className="mk-at-only">
                {t(`cols.${col}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.key} className={cx(row.sees && 'is-sees')}>
              <th scope="row">
                {t(`rows.${row.key}.who`)}
                {row.key === 'owner' ? <small>{t('rows.owner.note')}</small> : null}
              </th>
              <td data-label={t('cols.deals')}>{t(`rows.${row.key}.deals`)}</td>
              {ONLY.map((col) => (
                <td key={col} data-label={t(`cols.${col}`)} className="mk-at-mark">
                  {row.sees ? (
                    <span className="mk-at-yes">
                      <Check aria-hidden size={16} strokeWidth={2} />
                      <span className="sr-only">{t('yes')}</span>
                    </span>
                  ) : (
                    <span className="mk-at-no">
                      <Minus aria-hidden size={16} strokeWidth={1.75} />
                      <span className="sr-only">{t('no')}</span>
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
