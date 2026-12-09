/**
 * "identlayer checks, and writes it down." The file for unit 1804 drawn on a
 * clock: one lane for each of the four people, each entry of DEMO.spine at
 * its minute in its person's lane (DIRECTION.md, section 10.3). The report
 * draft at 10:44 is in it, so the drawing sits under a label that names the
 * officer as the one who sees it. On a phone the lanes become a tall list on
 * the same clock, never a scaled-down copy.
 */
import type { CSSProperties } from 'react'
import { getTranslations } from 'next-intl/server'
import { DEMO, type SpineRow } from '../graphics/demo'
import { plain } from '../site/rich'
import { Label } from '../site/type'
import { laneOf, minutes, type Lane } from './lanes'

const LANES: readonly Lane[] = ['agent', 'buyer', 'identlayer', 'officer']
const NAMES: Record<Lane, string> = { agent: DEMO.agent, buyer: DEMO.buyer, identlayer: 'identlayer', officer: DEMO.officer }

export async function Lanes() {
  const t = await getTranslations('marketing.how.checks')
  const rows: readonly SpineRow[] = DEMO.spine
  const first = minutes(rows[0]?.time ?? '10:24')
  const last = minutes(rows[rows.length - 1]?.time ?? '10:44')
  const at = (time: string) => ({ '--at': (minutes(time) - first) / (last - first) }) as CSSProperties
  return (
    <figure className="ed-hw-lanes-fig">
      <Label>{plain(t, 'label')}</Label>
      <div className="ed-hw-lanes" role="img" aria-label={plain(t, 'alt')}>
        <div className="ed-hw-lanes-heads" aria-hidden>
          {LANES.map((lane) => (
            <p key={lane}>
              <b>{NAMES[lane]}</b>
              <span>{t(`lanes.${lane}`)}</span>
            </p>
          ))}
        </div>
        <div className="ed-hw-lanes-clock" aria-hidden>
          {LANES.map((lane, index) => (
            <i key={lane} className="ed-hw-lanes-line" style={{ '--lane': index } as CSSProperties} />
          ))}
          {rows.map((row) => {
            const lane = LANES.indexOf(laneOf(row.who))
            return (
              <div key={row.time} className="ed-hw-lanes-entry" style={{ ...at(row.time), '--lane': lane } as CSSProperties}>
                <span className="ed-hw-lanes-time ed-mono">{row.time}</span>
                <i className="ed-hw-lanes-rule" />
                <i className="ed-hw-lanes-dot" />
                <span className="ed-hw-lanes-what">{row.what}</span>
              </div>
            )
          })}
        </div>
        <ol className="ed-hw-lanes-tall" aria-hidden>
          {rows.map((row) => (
            <li key={row.time}>
              <span className="ed-mono">{row.time}</span>
              <span>
                <small>{NAMES[laneOf(row.who)]}</small>
                {row.what}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  )
}
