/**
 * The activity report guide's drawing: the report as a form, with the fields
 * the guidance and the circular fix (RE-112 to RE-114, CR-004 to CR-018) and
 * the two they leave open, drawn as dashed empty fields (RE-112 notes, CR-004,
 * CR-010). Nothing here is a report draft: it describes the form, not a deal.
 */
import { getTranslations } from 'next-intl/server'
import { plain } from '../site/rich'
import { Figure, Mark } from './Figure'
import { GUIDE_WORDS } from './guides'

const FIXED = ['covers', 'cash', 'va', 'conv', 'via', 'docs', 'company'] as const
const OPEN = ['deadline', 'linked'] as const

export async function ReportForm() {
  const t = await getTranslations('marketing.guides.items.report.drawing')
  const w = (key: string) => plain(t, key as never, GUIDE_WORDS)
  return (
    <Figure label={w('label')} alt={w('alt')} className="ed-gfig-report">
      <div className="ed-form">
        <div className="ed-form-head">
          <p className="ed-form-title">{w('title')}</p>
          <p className="ed-form-sub">{w('sub')}</p>
        </div>
        <dl className="ed-form-rows">
          {FIXED.map((row) => (
            <div key={row} className="ed-form-row">
              <dt>{w(`rows.${row}`)}</dt>
              <dd>{w(`rows.${row}V`)}</dd>
            </div>
          ))}
          {OPEN.map((row) => (
            <div key={row} className="ed-form-row is-open">
              <dt>{w(`rows.${row}`)}</dt>
              <dd>
                <span className="ed-form-blank">
                  <Mark kind="open" />
                  {w('rows.open')}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Figure>
  )
}
