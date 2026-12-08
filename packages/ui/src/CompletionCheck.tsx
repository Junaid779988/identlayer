import { cx } from './cx'
import { MotionStyles, motionClass } from './motion'
import type { CSSProperties } from 'react'

export type CompletionCheckProps = {
  /** Names the mark, for example "Submitted". */
  label: string
  size?: number
  className?: string
}

/**
 * The buyer flow's one motion moment: a check mark that draws in 600ms on the
 * final card. With reduced motion it appears already drawn.
 */
export function CompletionCheck({ label, size = 64, className }: CompletionCheckProps) {
  return (
    <>
      <MotionStyles />
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        fill="none"
        role="img"
        aria-label={label}
        className={cx('text-cleared-500', className)}
      >
        <circle cx="32" cy="32" r="30" fill="var(--cleared-50)" />
        <path
          d="M20 33.5 28.5 42 44.5 24"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={motionClass.checkDraw}
          style={{ '--il-length': 37 } as CSSProperties}
        />
      </svg>
    </>
  )
}
