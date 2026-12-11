/**
 * The drawing of the four guides added in the buyer pass (politically exposed
 * persons, enhanced checks, tipping off, STR and SAR): one table in the funds
 * table's design, a row per case and a column per question, each cell an icon
 * and a word. The rows restate the guide's own cited paragraphs; they add no
 * rule of their own. The three sector guides of the checks pass use it too.
 */
import { getTranslations } from 'next-intl/server'
import { formatNumber } from '@/i18n/format'
import { plain } from '../site/rich'
import { Figure, Mark } from './Figure'
import { GUIDE_WORDS, TABLES, type TableKey } from './guides'

export async function RuleTable({ guide }: { guide: TableKey }) {
  const t = await getTranslations(`marketing.guides.items.${guide}.drawing`)
  const w = (key: string) => plain(t, key as never, GUIDE_WORDS)
  const table = TABLES[guide]
  return (
    <Figure label={w('label')} alt={w('alt')} className="ed-gfig-funds ed-gfig-rules">
      <table className="ed-ftable">
        <thead>
          <tr>
            <th scope="col" aria-hidden />
            <th scope="col">{w('head')}</th>
            {table.cols.map((col) => (
              <th key={col} scope="col" className="ed-ftable-q">
                {w(`cols.${col}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={row.key}>
              <td className="ed-ftable-n ed-num">{formatNumber(index + 1)}</td>
              <td>
                <p className="ed-ftable-name">{w(`rows.${row.key}.name`)}</p>
                <p className="ed-ftable-kind">{w(`rows.${row.key}.kind`)}</p>
              </td>
              {table.cols.map((col, at) => {
                const mark = row.marks[at] ?? null
                return (
                  <td key={col} className={mark === 'no' ? 'ed-ftable-no' : 'ed-ftable-yes'} data-q={w(`cols.${col}`)}>
                    {mark ? <Mark kind={mark} /> : null}
                    {w(`rows.${row.key}.${col}`)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Figure>
  )
}
