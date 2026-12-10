'use client'

/**
 * The record for unit 1804, and the page's one demonstration
 * (DIRECTION.md, section 10.1, item 7). The server works out the
 * fingerprints the file was written with; this component works them out
 * again, in the browser, from the rows as they stand. "Change 10:36 to 10:12"
 * edits one row, and the check shows where the chain breaks. `?tamper=1`
 * opens the page with the row changed.
 */
import { ICON_SIZE } from '@identlayer/ui'
import { useEffect, useState } from 'react'
import { chain, compare, groups, type Check, type Entry, type Link } from './record'

export type LedgerWords = {
  above: string
  change: string
  restore: string
  table: string
  cols: { time: string; who: string; what: string; prev: string; hash: string; check: string }
  checks: Record<Check, string>
  sealLabel: string
  sealChanged: string
}

const ICON: Record<Check, string> = {
  matches: 'M4 12l5 5L20 6',
  changed: 'M6 6l12 12M18 6L6 18',
  unproven: 'M5 12h14',
}

export function Ledger({ entries, written, tamper, words }: { entries: readonly Entry[]; written: Link[]; tamper: { row: number; time: string }; words: LedgerWords }) {
  const [changed, setChanged] = useState(false)
  const [now, setNow] = useState<Link[]>(written)

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tamper') === '1') setChanged(true)
  }, [])

  useEffect(() => {
    let live = true
    const rows = entries.map((entry, index) => (changed && index === tamper.row ? { ...entry, time: tamper.time } : entry))
    void chain(rows).then((links) => {
      if (live) setNow(links)
    })
    return () => {
      live = false
    }
  }, [changed, entries, tamper])

  const checks = compare(written, now)
  const root = now[now.length - 1]?.hash ?? ''
  const broken = checks.some((check) => check !== 'matches')
  const original = entries[tamper.row]?.time ?? ''

  return (
    <>
      <div className="ed-ledger-top">
        <p className="ed-label">{words.above}</p>
        <button type="button" className="ed-tamper" aria-pressed={changed} onClick={() => setChanged((value) => !value)}>
          {changed ? words.restore : words.change}
        </button>
      </div>
      <table className="ed-ledger" aria-label={words.table}>
        <thead>
          <tr>
            <th scope="col">{words.cols.time}</th>
            <th scope="col">{words.cols.who}</th>
            <th scope="col">{words.cols.what}</th>
            <th scope="col" className="ed-l-prev">
              {words.cols.prev}
            </th>
            <th scope="col">{words.cols.hash}</th>
            <th scope="col">{words.cols.check}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, index) => {
            const check = checks[index] ?? 'matches'
            const edited = changed && index === tamper.row
            return (
              <tr key={index} data-check={check}>
                <td className="ed-l-time">
                  {edited ? (
                    <>
                      <em>{tamper.time}</em>
                      <s>{original}</s>
                    </>
                  ) : (
                    entry.time
                  )}
                </td>
                <td className="ed-l-who">{entry.who}</td>
                <td>{entry.what}</td>
                <td className="ed-l-prev">{written[index]?.prev.slice(0, 8)}</td>
                <td>{written[index]?.hash.slice(0, 8)}</td>
                <td>
                  <span className="ed-ck" data-check={check}>
                    <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                      <path d={ICON[check]} />
                    </svg>
                    {words.checks[check]}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="ed-seal">
        <p className="ed-seal-label" aria-live="polite">
          {broken ? words.sealChanged : words.sealLabel}
        </p>
        <p className="ed-seal-fp" data-changed={broken || undefined}>
          {groups(root)}
        </p>
      </div>
    </>
  )
}
