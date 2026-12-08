'use client'

import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import type { ReactNode } from 'react'
import { cx } from './cx'
import { MotionStyles, motionClass } from './motion'

/** Wrap the app once so tooltips share one delay. */
export function TooltipProvider({ children, delayDuration = 300 }: { children: ReactNode; delayDuration?: number }) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration}>{children}</TooltipPrimitive.Provider>
}

export type TooltipProps = {
  /** A few plain words. Never the only place something is explained. */
  content: ReactNode
  /** One focusable element. */
  children: ReactNode
  /** start and end follow the reading direction given in dir. */
  side?: 'top' | 'bottom' | 'start' | 'end'
  dir?: 'ltr' | 'rtl'
  align?: 'start' | 'center' | 'end'
  /** Skip rendering the tooltip, for example when the label is already visible. */
  disabled?: boolean
}

/** Works with or without a TooltipProvider above it. */
export function Tooltip({ content, children, side = 'top', align = 'center', dir = 'ltr', disabled }: TooltipProps) {
  if (disabled) return <>{children}</>
  const physical =
    side === 'start' ? (dir === 'rtl' ? 'right' : 'left') : side === 'end' ? (dir === 'rtl' ? 'left' : 'right') : side
  return (
    <TooltipPrimitive.Provider delayDuration={300}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={physical}
            align={align}
            sideOffset={8}
            collisionPadding={8}
            className={cx(
              'z-50 max-w-64 rounded-control bg-ink px-3 py-2 text-caption text-white',
              motionClass.fadeIn,
            )}
          >
            <MotionStyles />
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}
