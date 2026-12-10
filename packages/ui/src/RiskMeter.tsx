import type { ReactNode } from 'react'
import { cx } from './cx'
import { Link } from './Link'

export type RiskLevel = 'low' | 'medium' | 'high'
const levels: readonly RiskLevel[] = ['low', 'medium', 'high']

const fill: Record<RiskLevel, string> = {
  low: 'bg-cleared-500',
  medium: 'bg-hold-500',
  high: 'bg-declined-500',
}
const text: Record<RiskLevel, string> = {
  low: 'text-cleared-700',
  medium: 'text-hold-700',
  high: 'text-declined-700',
}

export type RiskReason = {
  id: string
  /** The reason in plain words, for example "Partial match on the UN list". */
  text: ReactNode
  /** Where the evidence lives: the record behind the reason, or the factor row when no single record is. */
  href: string
  /** A short line under the reason, for example to say the link opens the factor rather than one record. */
  note?: ReactNode
  /** What the link opens, written to `data-evidence` for tests, for example "payment" or "factor". */
  evidence?: string
}

export type RiskMeterProps = {
  level: RiskLevel
  /** Names for the three segments. */
  labels: Record<RiskLevel, string>
  /** Names the meter for assistive technology, for example "Risk: medium". */
  summary: string
  /** Heading for the reasons, for example "Why". */
  reasonsLabel?: ReactNode
  /** Only the first three are shown. Each links to its evidence. */
  reasons?: readonly RiskReason[]
  className?: string
}

/** A recommendation only: the officer decides. */
export function RiskMeter({ level, labels, summary, reasonsLabel, reasons = [], className }: RiskMeterProps) {
  const top = reasons.slice(0, 3)
  return (
    <div className={cx('flex flex-col gap-3', className)}>
      <div role="img" aria-label={summary} className="grid grid-cols-3 gap-1">
        {levels.map((item) => {
          const active = item === level
          return (
            <div key={item} className="flex flex-col gap-1">
              <span className={cx('h-2 rounded-full', active ? fill[item] : 'bg-line')} />
              <span className={cx('text-caption', active ? text[item] : 'font-normal text-ink-3')}>{labels[item]}</span>
            </div>
          )
        })}
      </div>
      {top.length > 0 ? (
        <div className="flex flex-col gap-1">
          {reasonsLabel !== undefined ? <div className="text-caption text-ink-2">{reasonsLabel}</div> : null}
          <ol className="flex flex-col gap-1 [@media(pointer:coarse)]:gap-0">
            {top.map((reason) => (
              <li key={reason.id} className="flex flex-col text-label font-normal" data-evidence={reason.evidence}>
                {/* A reason can wrap, so on coarse pointers the link itself becomes a 44px row. */}
                <Link
                  href={reason.href}
                  inline
                  className="[@media(pointer:coarse)]:flex [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:items-center"
                >
                  {reason.text}
                </Link>
                {reason.note !== undefined ? <span className="text-caption font-normal text-ink-2">{reason.note}</span> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  )
}
