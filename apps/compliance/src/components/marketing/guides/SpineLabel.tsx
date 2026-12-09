/**
 * The record keeping guide's drawing: the label on the spine of one box file,
 * with the finger hole of the box above it. It lists the events that start
 * the five years, from both lists (DG-343, ER-100), and which have happened
 * to this file; the inspection came last, so the date follows it.
 */
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'
import { plain } from '../site/rich'
import { Figure, Mark } from './Figure'
import { GUIDE_WORDS } from './guides'

const EVENTS = [
  { key: 'relationship', recorded: true },
  { key: 'transaction', recorded: true },
  { key: 'inspection', recorded: true, latest: true },
  { key: 'judgment', recorded: false },
  { key: 'investigation', recorded: false },
  { key: 'dissolution', recorded: false },
] as const

export async function SpineLabel() {
  const t = await getTranslations('marketing.guides.items.records.drawing')
  const w = (key: string) => plain(t, key as never, GUIDE_WORDS)
  return (
    <Figure label={w('label')} alt={w('alt')} className="ed-gfig-spine">
      <div className="ed-spine">
        <span className="ed-spine-hole" />
        <div className="ed-spine-label">
          <p className="ed-spine-file">
            <span>{w('file')}</span> {DEMO.file}
          </p>
          <p className="ed-spine-property">{DEMO.property}</p>
          <p className="ed-spine-keep">{w('keep')}</p>
          <ul className="ed-spine-events">
            {EVENTS.map((event) => (
              <li key={event.key} className={'latest' in event ? 'is-latest' : event.recorded ? 'is-recorded' : 'is-none'}>
                <span className="ed-spine-event">{w(`events.${event.key}`)}</span>
                <span className="ed-spine-state">
                  <Mark kind={event.recorded ? 'yes' : 'no'} />
                  {'latest' in event ? w('latest') : event.recorded ? w('recorded') : w('none')}
                </span>
              </li>
            ))}
          </ul>
          <div className="ed-spine-until">
            <p>{w('until')}</p>
            <p>{w('untilV')}</p>
          </div>
        </div>
      </div>
    </Figure>
  )
}
