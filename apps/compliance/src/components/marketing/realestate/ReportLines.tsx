'use client'

/**
 * Chapter 5's moving part (DIRECTION.md, section 10.2): the three lines a
 * payment on a freehold sale can cross, each drawn as a horizontal rule on
 * the same AED scale, and the sale of unit 1804 moving across them as the
 * page scrolls. Its cash arrives in two payments and crosses the first line;
 * nothing is paid in, or converted from, a virtual asset, and for those two
 * lines any amount would be enough, so their mark sits at zero.
 *
 * Progress `p` drives the same pure function as the home page's cash line
 * (graphics/cash.ts). `?p=` freezes it; reduced motion shows the end state;
 * the server renders the end state.
 */
import { ICON_SIZE } from '@identlayer/ui'
import { useRef, useState, type CSSProperties } from 'react'
import { cashAt, type CashPhase } from '../graphics/cash'
import { useScrollMoment } from '../motion/useScrollMoment'

export type ReportLinesWords = {
  alt: string
  lines: { cash: string; paid: string; converted: string }
  at: string
  any: string
  zero: string
  crossed: string
  aed: string
  caps: Record<CashPhase, string>
  ticks: string[]
}

const fmt = new Intl.NumberFormat('en-AE-u-nu-latn')

function Crossed({ word }: { word: string }) {
  return (
    <span className="ed-rline-crossed">
      <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
      {word}
    </span>
  )
}

export function ReportLines({ payments, line, max, words }: { payments: [number, number]; line: number; max: number; words: ReportLinesWords }) {
  const pin = useRef<HTMLDivElement>(null)
  const total = useRef<HTMLSpanElement>(null)
  const [phase, setPhase] = useState<CashPhase>('over')

  useScrollMoment(pin, (p) => {
    const node = pin.current
    if (!node) return
    const f = cashAt(p, payments, line)
    node.style.setProperty('--f1', String(f.fills[0] ?? 0))
    node.style.setProperty('--f2', String(f.fills[1] ?? 0))
    if (total.current) total.current.textContent = fmt.format(f.total)
    setPhase(f.phase)
  })

  const share = (amount: number) => amount / max
  const style = { '--one': share(payments[0]), '--two': share(payments[1]), '--line': share(line), '--f1': 1, '--f2': 1 } as CSSProperties
  const over = phase === 'over'

  return (
    <div ref={pin} className="ed-pin ed-rlines-pin" style={style}>
      <div className="ed-stage">
        <div className="ed-wrap ed-grid">
          <p className="ed-rlines-cap" aria-live="polite">
            {words.caps[phase]}
          </p>
          <div className="ed-rlines" role="img" aria-label={words.alt}>
            <div className="ed-rline ed-rline-cash" data-crossed={over ? '' : undefined} aria-hidden>
              <p className="ed-rline-name">{words.lines.cash}</p>
              <div className="ed-rline-track">
                <i className="ed-rline-rule" />
                <i className="ed-rline-seg ed-rline-seg-1" />
                <i className="ed-rline-seg ed-rline-seg-2" />
                <span className="ed-rline-mark ed-rline-mark-line">
                  <em>{words.at}</em>
                </span>
                <div className="ed-rline-ticks">
                  {words.ticks.map((tick, index) => (
                    <span key={tick} style={{ insetInlineStart: `${(index / (words.ticks.length - 1)) * 100}%` }}>
                      {tick}
                    </span>
                  ))}
                </div>
              </div>
              <p className="ed-rline-state">
                <span className="ed-mono">
                  {words.aed} <span ref={total}>{fmt.format(payments[0] + payments[1])}</span>
                </span>
                {over ? <Crossed word={words.crossed} /> : null}
              </p>
            </div>
            {(['paid', 'converted'] as const).map((key) => (
              <div key={key} className="ed-rline ed-rline-va" aria-hidden>
                <p className="ed-rline-name">{words.lines[key]}</p>
                <div className="ed-rline-track">
                  <i className="ed-rline-rule" />
                  <span className="ed-rline-mark ed-rline-mark-zero">
                    <em>{words.any}</em>
                  </span>
                </div>
                <p className="ed-rline-state">
                  <span className="ed-mono">{words.aed} 0</span>
                  <small>{words.zero}</small>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
