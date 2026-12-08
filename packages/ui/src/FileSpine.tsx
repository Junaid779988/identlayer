'use client'

import { useId, useState, type ReactNode } from 'react'
import { cx, focusRing } from './cx'
import { EvidenceCard } from './cards'
import { MotionStyles, motionClass } from './motion'

export type FileSpineEntry = {
  id: string
  /** When it happened, as an ISO string or Date. Used for ordering and the time element. */
  at: string | Date
  /** The time as the reader should see it, for example "10:42". */
  timeLabel: string
  /** Who did it: a named person or the system. */
  actor: ReactNode
  /** One line on what happened. */
  summary: ReactNode
  /** Full content hash of the record. The first 8 characters show until expanded. */
  hash: string
  /** Optional 20px icon for the kind of event. */
  icon?: ReactNode
}

function toTime(at: string | Date): number {
  const value = at instanceof Date ? at.getTime() : Date.parse(at)
  return Number.isNaN(value) ? 0 : value
}

/** Newest first. Entries with the same time keep their given order. */
export function sortNewestFirst<T extends { at: string | Date }>(entries: readonly T[]): T[] {
  return entries
    .map((entry, index) => ({ entry, index, time: toTime(entry.at) }))
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .map((item) => item.entry)
}

export function shortHash(hash: string): string {
  return hash.slice(0, 8)
}

/* Hash ------------------------------------------------------------------ */

export type HashProps = {
  hash: string
  /** Names the collapsed control, for example "Show full hash". */
  expandLabel: string
  /** Names the expanded control, for example "Show short hash". */
  collapseLabel: string
  className?: string
}

/** Eight characters in mono that expand to the full hash. Mono identifiers are never mirrored. */
export function Hash({ hash, expandLabel, collapseLabel, className }: HashProps) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const canExpand = hash.length > 8
  if (!canExpand) {
    return (
      <code dir="ltr" className={cx('font-mono text-caption font-normal text-ink-2', className)}>
        {hash}
      </code>
    )
  }
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={id}
      aria-label={open ? collapseLabel : expandLabel}
      title={open ? collapseLabel : expandLabel}
      onClick={() => setOpen((value) => !value)}
      className={cx(
        'inline-flex max-w-full rounded-[4px] bg-mist px-1 text-start font-mono text-caption font-normal text-ink-2',
        'transition-colors duration-150 hover:text-ink [@media(pointer:coarse)]:py-2',
        focusRing,
        className,
      )}
    >
      <code id={id} dir="ltr" className={cx('font-mono', open ? 'break-all' : 'whitespace-nowrap')}>
        {open ? hash : shortHash(hash)}
      </code>
    </button>
  )
}

/* Spine ----------------------------------------------------------------- */

export type FileSpineProps = {
  entries: readonly FileSpineEntry[]
  /** Names the list, for example "File spine". */
  label: string
  expandHashLabel: string
  collapseHashLabel: string
  /** Shown when there are no entries yet. */
  empty?: ReactNode
  className?: string
}

/**
 * The record an inspector reads: a vertical line with an evidence card for
 * every event, newest at the top. An entry added after first render slides in
 * over 200ms; entries present at first render do not move.
 */
export function FileSpine({ entries, label, expandHashLabel, collapseHashLabel, empty, className }: FileSpineProps) {
  const [initialIds] = useState(() => new Set(entries.map((entry) => entry.id)))
  const ordered = sortNewestFirst(entries)

  if (ordered.length === 0) {
    return empty !== undefined ? <div className={cx('text-label font-normal text-ink-2', className)}>{empty}</div> : null
  }

  return (
    <>
      <MotionStyles />
      <ol aria-label={label} className={cx('ms-1 flex flex-col gap-3 border-s border-line', className)}>
        {ordered.map((entry) => {
          const isNew = !initialIds.has(entry.id)
          const iso = entry.at instanceof Date ? entry.at.toISOString() : entry.at
          return (
            <li
              key={entry.id}
              id={`evidence-${entry.id}`}
              data-new={isNew ? '' : undefined}
              className={cx('relative scroll-mt-24 ps-6', isNew && motionClass.spineIn)}
            >
              {/* Connector from the spine line to the card. */}
              <span aria-hidden className="absolute start-0 top-6 w-6 border-t border-line" />
              <span
                aria-hidden
                className="absolute -start-[4.5px] top-[20px] size-2 rounded-full border border-ink-3 bg-canvas"
              />
              <EvidenceCard className="relative target:outline-2 target:outline-cobalt-500">
                <div className="flex items-start gap-3">
                  {entry.icon !== undefined ? <span className="mt-[2px] shrink-0 text-ink-2">{entry.icon}</span> : null}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-caption text-ink-2">
                      <time dateTime={iso} className="tabular-nums">
                        {entry.timeLabel}
                      </time>
                      <span className="font-normal">{entry.actor}</span>
                    </div>
                    <div className="text-label text-ink">{entry.summary}</div>
                    <div>
                      <Hash hash={entry.hash} expandLabel={expandHashLabel} collapseLabel={collapseHashLabel} />
                    </div>
                  </div>
                </div>
              </EvidenceCard>
            </li>
          )
        })}
      </ol>
    </>
  )
}
