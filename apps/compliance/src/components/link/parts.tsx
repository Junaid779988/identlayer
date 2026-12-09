'use client'

import { cx, statusIcon, statusTint, type Status } from '@identlayer/ui'
import { CircleAlert } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

/**
 * The one heading of a screen. It takes focus when the screen appears, so a
 * keyboard or screen reader user lands at the top of the new step, and the
 * page scrolls there on a phone.
 */
export function ScreenTitle({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }, [])
  return (
    <h1 ref={ref} tabIndex={-1} className="text-section text-ink outline-none">
      {children}
    </h1>
  )
}

/** Why a step exists, said before it asks for anything. Quiet, on mist. */
export function Reason({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2 rounded-floating bg-mist p-4 text-label font-normal text-ink-2">{children}</div>
}

/** Where a step stands: icon, title and one line, on the status tint. Never colour alone. */
export function Notice({ status, title, children, testId }: { status: Status; title: string; children?: ReactNode; testId?: string }) {
  const Icon = statusIcon[status]
  return (
    <div className={cx('flex items-start gap-3 rounded-floating p-4', statusTint[status])} data-testid={testId} data-status={status}>
      <Icon aria-hidden size={20} strokeWidth={1.75} className="mt-[2px] shrink-0" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-label">{title}</p>
        {children !== undefined ? <p className="text-label font-normal">{children}</p> : null}
      </div>
    </div>
  )
}

/** Something went wrong, in plain words, with how to fix it. Announced when it appears. */
export function Problem({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-floating bg-declined-50 p-4 text-declined-700" data-testid="link-problem">
      <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="mt-[2px] shrink-0" />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <p className="text-label font-normal">{children}</p>
        {action}
      </div>
    </div>
  )
}
