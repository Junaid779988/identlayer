'use client'

/**
 * The page's one scroll moment (DIRECTION.md, sections 7 and 10.1, item 5).
 * A 210vh runway with a sticky stage. As the page scrolls through it, two
 * cash payments fill a ruled bar, the total steps up as each one lands, the
 * AED 55,000 line turns cobalt when it is crossed, and the officer's draft
 * wipes in from the top. The agent's row beside it never changes.
 *
 * Everything is a function of progress `p` (./cash.ts). `?p=0.6` freezes it.
 * With reduced motion it shows the end state. The words arrive as props; the
 * server renders the end state so the page reads complete without script.
 */
import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useScrollMoment } from '../motion/useScrollMoment'
import { cashAt, type CashPhase } from './cash'

export type CashWords = {
  alt: string
  aed: string
  captions: Record<CashPhase, string>
  first: string
  second: string
  amounts: [string, string]
  line: string
  lineNote: string
  ticks: string[]
  officerSees: string
  cashOnSale: string
  none: string
  below: string
  over: string
  agentSees: string
}

const fmt = new Intl.NumberFormat('en-AE-u-nu-latn')

export function CashMoment({ payments, line, max, words, draft, agent }: { payments: [number, number]; line: number; max: number; words: CashWords; draft: ReactNode; agent: ReactNode }) {
  const pin = useRef<HTMLDivElement>(null)
  const meter = useRef<HTMLDivElement>(null)
  const total = useRef<HTMLSpanElement>(null)
  const before = useRef<HTMLParagraphElement>(null)
  const [phase, setPhase] = useState<CashPhase>('over')

  useScrollMoment(pin, (p) => {
    const node = pin.current
    const m = meter.current
    if (!node || !m) return
    const f = cashAt(p, payments, line)
    m.style.setProperty('--f1', String(f.fills[0] ?? 0))
    m.style.setProperty('--f2', String(f.fills[1] ?? 0))
    m.toggleAttribute('data-one', (f.fills[0] ?? 0) > 0.02)
    m.toggleAttribute('data-two', (f.fills[1] ?? 0) > 0.02)
    node.style.setProperty('--draft', String(f.draft))
    node.classList.toggle('ed-cash-over', f.phase === 'over')
    if (total.current) total.current.textContent = fmt.format(f.total)
    if (before.current) before.current.textContent = f.phase === 'zero' ? words.none : (f.phase === 'over' ? words.over : words.below).replace('{amount}', fmt.format(f.total))
    setPhase(f.phase)
  })

  const share = (amount: number) => amount / max
  const style = { '--one': share(payments[0]), '--two': share(payments[1]), '--line': share(line) } as CSSProperties

  return (
    <div ref={pin} className="ed-pin ed-cash-over">
      <div className="ed-stage">
        <div className="ed-wrap ed-grid">
          <div ref={meter} className="ed-meter" style={style} data-one="" data-two="" role="img" aria-label={words.alt}>
            <p className="ed-total" aria-hidden>
              <small>{words.aed}</small>
              <span ref={total}>{fmt.format(payments[0] + payments[1])}</span>
            </p>
            <p className="ed-cashcap" aria-hidden>
              {words.captions[phase]}
            </p>
            <p className="ed-paylab ed-paylab-1" aria-hidden>
              {words.first}
              <b>{words.amounts[0]}</b>
            </p>
            <p className="ed-paylab ed-paylab-2" aria-hidden>
              {words.second}
              <b>{words.amounts[1]}</b>
            </p>
            <div className="ed-bar" aria-hidden>
              <i className="ed-seg ed-seg-1" />
              <i className="ed-seg ed-seg-2" />
              <div className="ed-mark">
                <span>
                  {words.line}
                  <em>{words.lineNote}</em>
                </span>
              </div>
            </div>
            <div className="ed-ticks" aria-hidden>
              {words.ticks.map((tick, index) => (
                <span key={tick} style={{ insetInlineStart: `${(index / (words.ticks.length - 1)) * 100}%` }}>
                  {tick}
                </span>
              ))}
            </div>
          </div>
          <div className="ed-views">
            <div className="ed-view">
              <p className="ed-label">{words.officerSees}</p>
              <div className="ed-paper">
                <div className="ed-paper-before">
                  <p className="ed-paper-k">{words.cashOnSale}</p>
                  <p ref={before} className="ed-paper-v">
                    {words.over.replace('{amount}', fmt.format(payments[0] + payments[1]))}
                  </p>
                </div>
                <div className="ed-paper-draft">
                  <div className="ed-paper-draft-in">{draft}</div>
                </div>
              </div>
            </div>
            <div className="ed-view">
              <p className="ed-label">{words.agentSees}</p>
              {agent}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
