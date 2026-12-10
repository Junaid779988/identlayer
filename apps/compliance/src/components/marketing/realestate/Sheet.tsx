/**
 * A sheet of paper from the file for unit 1804, drawn flat: white, a 1 px ink
 * border, rows ruled with Line, and its index tab on the right edge at the
 * place the film gives it (Identity first, Funds third, Screening fourth), so
 * each sheet on this page reads as one page of the same file.
 */
import { ICON_SIZE } from '@identlayer/ui'
import type { ReactNode } from 'react'

/** The order of the tabs down the edge of the file, as in the hero film. */
const TAB_SLOTS = 6

export function Sheet({ tab, slot, title, meta, className, children }: { tab: string; slot: number; title: string; meta?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={['ed-rsheet', className].filter(Boolean).join(' ')} style={{ '--slot': slot, '--slots': TAB_SLOTS } as React.CSSProperties}>
      <span className="ed-rsheet-tab" aria-hidden>
        <span className="ed-vertical">{tab}</span>
      </span>
      <div className="ed-rsheet-head">
        <p className="ed-rsheet-title">{title}</p>
        {meta ? <p className="ed-rsheet-meta">{meta}</p> : null}
      </div>
      {children}
    </div>
  )
}

/** Status inside a drawing: an icon and a word, never colour alone. */
export function Status({ kind, children }: { kind: 'ok' | 'none'; children: ReactNode }) {
  return (
    <span className="ed-rstatus">
      <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
        {kind === 'ok' ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <><circle cx="12" cy="12" r="8.5" /><path d="M8 12h8" /></>}
      </svg>
      {children}
    </span>
  )
}
