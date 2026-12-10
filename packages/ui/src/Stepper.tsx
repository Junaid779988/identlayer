import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './cx'
import { ICON_SIZE } from './icons'

export type StepperStep = { id: string; label: ReactNode }

export type StepperProps = {
  steps: readonly StepperStep[]
  /** Zero-based index of the current step. */
  current: number
  /** Names the list, for example "Progress". */
  label: string
  /** Shown above the bar, for example "Step 2 of 4". */
  positionLabel?: ReactNode
  /** Read out after a finished step's name, for example "done". */
  doneLabel?: string
  className?: string
}

/**
 * For the buyer flow and the new-deal wizard only: both really are sequences.
 * Uses the brand accent, which is cobalt unless a BrandScope sets it.
 */
export function Stepper({ steps, current, label, positionLabel, doneLabel, className }: StepperProps) {
  return (
    <div className={cx('@container flex flex-col gap-3', className)}>
      {positionLabel !== undefined ? <div className="text-label text-ink-2 tabular-nums">{positionLabel}</div> : null}
      <ol aria-label={label} className="flex gap-2">
        {steps.map((step, index) => {
          const state = index < current ? 'done' : index === current ? 'current' : 'upcoming'
          return (
            <li
              key={step.id}
              data-state={state}
              aria-current={state === 'current' ? 'step' : undefined}
              className="flex min-w-0 flex-1 flex-col gap-2"
            >
              <span className={cx('h-1 rounded-full', state === 'upcoming' ? 'bg-line' : 'bg-accent')} />
              <span
                className={cx(
                  'hidden items-center gap-1 text-caption @md:flex',
                  state === 'current' ? 'text-ink' : state === 'done' ? 'text-ink-2' : 'font-normal text-ink-3',
                )}
              >
                {state === 'done' ? <Check aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" /> : null}
                <span className="truncate">{step.label}</span>
              </span>
              {/* In a narrow container only the bars show, so keep the names for screen readers. */}
              <span className="sr-only @md:hidden">{step.label}</span>
              {state === 'done' && doneLabel ? <span className="sr-only">{doneLabel}</span> : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
