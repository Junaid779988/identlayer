import { CircleCheck, CirclePause, CircleX, Loader, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './cx'
import { ICON_SIZE } from './icons'
import { statusTint, type Status } from './sectors'

export const statusIcon: Record<Status, LucideIcon> = {
  cleared: CircleCheck,
  hold: CirclePause,
  declined: CircleX,
  progress: Loader,
}

export type StatusPillProps = {
  status: Status
  /** Always shown next to the icon. Status is never colour alone. */
  label: ReactNode
  size?: 'sm' | 'md'
  className?: string
}

/**
 * Icon plus label on the status 50 tint, text in 700. When the status changes
 * the colours cross over 240ms, the console's one motion moment (brief 6.8).
 */
export function StatusPill({ status, label, size = 'md', className }: StatusPillProps) {
  const Icon = statusIcon[status]
  return (
    <span
      data-status={status}
      className={cx(
        'inline-flex max-w-full items-center rounded-full whitespace-nowrap transition-colors duration-[var(--motion-status)] ease-out',
        size === 'sm' ? 'h-6 gap-1 px-2 text-caption' : 'h-8 gap-2 ps-2 pe-3 text-label',
        statusTint[status],
        className,
      )}
    >
      <Icon aria-hidden size={size === 'sm' ? ICON_SIZE.inline : ICON_SIZE.ui} strokeWidth={1.75} className="shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  )
}
