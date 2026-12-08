import type { ReactNode } from 'react'
import { cx } from './cx'

export type EmptyStateProps = {
  /** One abstract illustration from this package. */
  illustration: ReactNode
  /** One sentence on what belongs here, for example "No deals yet. Start one and send your first buyer link." */
  message: ReactNode
  /** One button that creates the first item. */
  action?: ReactNode
  className?: string
}

export function EmptyState({ illustration, message, action, className }: EmptyStateProps) {
  return (
    <div className={cx('flex flex-col items-center gap-6 px-6 py-12 text-center', className)}>
      {illustration}
      <p className="max-w-[44ch] text-body text-ink-2">{message}</p>
      {action}
    </div>
  )
}
