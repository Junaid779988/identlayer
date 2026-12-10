'use client'

/**
 * The record as paper slips, chained (DIRECTION.md, section 10.4). Each slip
 * prints its entry and two fingerprints: the one before it and its own, so
 * the same eight characters sit either side of each link. Entry 4 was changed
 * after it was written. As the page scrolls, the check runs along the slips
 * and gives each its word, then the chain comes apart where it broke.
 *
 * Every fingerprint is worked out on the server from the words on the slips
 * (../graphics/record.ts) and arrives as props; nothing here is typed by hand.
 * `?p=` freezes the moment; reduced motion and the server render show the end.
 */
import { ICON_SIZE } from '@identlayer/ui'
import { useRef, useState, type CSSProperties } from 'react'
import { useScrollMoment } from '../motion/useScrollMoment'
import type { Check, Entry, Link } from '../graphics/record'
import { slipsAt, type SlipsPhase } from './slips'

export type SlipsWords = {
  label: string
  alt: string
  entry: string
  prev: string
  hash: string
  again: string
  waiting: string
  captions: Record<SlipsPhase, string>
  checks: Record<Check, string>
}

const ICON: Record<Check, string> = {
  matches: 'M4 12l5 5L20 6',
  changed: 'M6 6l12 12M18 6L6 18',
  unproven: 'M5 12h14',
}

const short = (hash: string | undefined) => (hash ?? '').slice(0, 8)

export function Slips({ entries, written, now, checks, words }: { entries: readonly Entry[]; written: readonly Link[]; now: readonly Link[]; checks: readonly Check[]; words: SlipsWords }) {
  const pin = useRef<HTMLDivElement>(null)
  const broken = Math.max(0, checks.indexOf('changed'))
  const [checked, setChecked] = useState(entries.length)
  const [phase, setPhase] = useState<SlipsPhase>('broken')

  useScrollMoment(pin, (p) => {
    const frame = slipsAt(p, entries.length, broken)
    pin.current?.style.setProperty('--open', String(frame.open))
    setChecked(frame.checked)
    setPhase(frame.phase)
  })

  return (
    <div ref={pin} className="ed-pin ed-slips-pin" style={{ '--open': 1 } as CSSProperties}>
      <div className="ed-stage">
        <div className="ed-wrap ed-slips-stage">
          <p className="ed-label">{words.label}</p>
          <ol className="ed-slips" role="img" aria-label={words.alt}>
            {entries.map((entry, index) => {
              const check = checks[index] ?? 'unproven'
              const shown = index < checked
              return (
                <li key={entry.time + entry.what} className="ed-slip" data-side={index < broken ? 'a' : 'b'} data-check={shown ? check : 'waiting'} aria-hidden>
                  <p className="ed-slip-n ed-mono">{words.entry.replace('{n}', String(index + 1))}</p>
                  <p className="ed-slip-time ed-mono">{entry.time}</p>
                  <p className="ed-slip-who">{entry.who}</p>
                  <p className="ed-slip-what">{entry.what}</p>
                  <div className="ed-slip-fp ed-mono">
                    <p>
                      <span>{words.prev}</span>
                      {short(written[index]?.prev)}
                    </p>
                    <p>
                      <span>{words.hash}</span>
                      {short(written[index]?.hash)}
                      {index > 0 ? <i className="ed-slip-in" /> : null}
                      {index < entries.length - 1 ? <i className="ed-slip-out" /> : null}
                    </p>
                  </div>
                  {check === 'changed' && shown ? (
                    <p className="ed-slip-again ed-mono">
                      <span>{words.again}</span>
                      {short(now[index]?.hash)}
                    </p>
                  ) : null}
                  <p className="ed-slip-check">
                    {shown ? (
                      <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                        <path d={ICON[check]} />
                      </svg>
                    ) : null}
                    {shown ? words.checks[check] : words.waiting}
                  </p>
                </li>
              )
            })}
          </ol>
          <p className="ed-slips-cap">
            {words.captions[phase]}
          </p>
        </div>
      </div>
    </div>
  )
}
