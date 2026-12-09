/**
 * Whether something exists yet, as icon plus words (never colour alone).
 * "In the build" and "In identlayer" use the cleared check; "Before launch"
 * and "Not in identlayer yet" use the clock, in ink-2, like "Coming next":
 * this is a fact about the product, not a product status.
 */
import { cx } from '@identlayer/ui'
import { CircleCheck, Clock } from 'lucide-react'

export function Status({ done, label, className }: { done: boolean; label: string; className?: string }) {
  return (
    <span className={cx('mk-state', done ? 'is-done' : 'is-later', className)}>
      {done ? <CircleCheck aria-hidden size={16} strokeWidth={1.75} /> : <Clock aria-hidden size={16} strokeWidth={1.75} />}
      {label}
    </span>
  )
}
