import { Check, Circle } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './cx'

export type ChecklistKey = 'identity' | 'owners' | 'sourceOfFunds' | 'screening'
export const CHECKLIST_ORDER: readonly ChecklistKey[] = ['identity', 'owners', 'sourceOfFunds', 'screening']

export type ChecklistPart = {
  label: string
  done: boolean
}

export type ProgressRingProps = {
  /** The four parts of the party checklist. */
  parts: Record<ChecklistKey, ChecklistPart>
  /** Names the ring for assistive technology, for example "2 of 4 checks complete". */
  summary: string
  /** Diameter in px. */
  size?: 48 | 64
  /** Show the four parts as a list beside the ring. */
  showList?: boolean
  /** Text in the centre. Defaults to the count of completed parts. */
  center?: ReactNode
  className?: string
}

const RADIUS = 20
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const GAP = 5
const SEGMENT = CIRCUMFERENCE / 4 - GAP

export function ProgressRing({ parts, summary, size = 48, showList = false, center, className }: ProgressRingProps) {
  const ordered = CHECKLIST_ORDER.map((key) => ({ key, ...parts[key] }))
  const done = ordered.filter((part) => part.done).length
  return (
    <div className={cx('inline-flex items-center gap-4', className)}>
      <div role="img" aria-label={summary} className="relative shrink-0" style={{ inlineSize: size, blockSize: size }}>
        {/* Charts are never mirrored, so the ring keeps one direction in both scripts. */}
        <svg viewBox="0 0 48 48" width={size} height={size} fill="none" aria-hidden>
          {ordered.map((part, index) => (
            <circle
              key={part.key}
              cx="24"
              cy="24"
              r={RADIUS}
              strokeWidth="4"
              strokeLinecap="round"
              stroke={part.done ? 'var(--cobalt-500)' : 'var(--line)'}
              strokeDasharray={`${SEGMENT} ${CIRCUMFERENCE - SEGMENT}`}
              transform={`rotate(${-90 + index * 90 + (GAP / 2 / CIRCUMFERENCE) * 360} 24 24)`}
              style={{ transition: 'stroke var(--motion-status, 240ms) ease-out' }}
            />
          ))}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-caption text-ink tabular-nums">
          {center ?? done}
        </span>
      </div>
      {showList ? (
        <ul className="flex flex-col gap-1">
          {ordered.map((part) => (
            <li
              key={part.key}
              data-done={part.done}
              className={cx('flex items-center gap-2 text-label font-normal', part.done ? 'text-ink' : 'text-ink-2')}
            >
              {part.done ? (
                <Check aria-hidden size={16} strokeWidth={2} className="shrink-0 text-cobalt-600" />
              ) : (
                <Circle aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-ink-3" />
              )}
              {part.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
