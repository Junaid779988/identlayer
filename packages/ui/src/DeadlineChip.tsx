import { CircleAlert, Clock, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './cx'
import { ICON_SIZE } from './icons'

export type DeadlineTone = 'calm' | 'hold' | 'declined'

/** Hold tint at 2 business days or fewer; declined at 0 or overdue (brief 6.7). */
export function deadlineTone(businessDaysRemaining: number): DeadlineTone {
  if (!(businessDaysRemaining > 0)) return 'declined'
  if (businessDaysRemaining <= 2) return 'hold'
  return 'calm'
}

const tones: Record<DeadlineTone, string> = {
  calm: 'bg-mist text-ink-2',
  hold: 'bg-hold-50 text-hold-700',
  declined: 'bg-declined-50 text-declined-700',
}
const icons = { calm: Clock, hold: TriangleAlert, declined: CircleAlert } as const

export type DeadlineChipProps = {
  /** Whole business days left. Zero or less means due or overdue. */
  businessDaysRemaining: number
  /** The words to show, for example "3 business days", "Due today" or "2 days overdue". */
  label: ReactNode
  className?: string
}

export function DeadlineChip({ businessDaysRemaining, label, className }: DeadlineChipProps) {
  const tone = deadlineTone(businessDaysRemaining)
  const Icon = icons[tone]
  return (
    <span
      data-tone={tone}
      className={cx(
        'inline-flex h-6 items-center gap-1 rounded-full ps-2 pe-3 text-caption whitespace-nowrap tabular-nums',
        tones[tone],
        className,
      )}
    >
      <Icon aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
      {label}
    </span>
  )
}
