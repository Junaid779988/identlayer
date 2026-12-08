'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './cx'
import { floatingSurface } from './cards'
import { IconButton } from './Button'
import { MotionStyles, motionClass } from './motion'

export const overlayClass = cx(
  'fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/40 p-4',
  motionClass.fadeIn,
)

export type DialogProps = {
  title: ReactNode
  /** One or two sentences on what this dialog asks for and why. */
  description?: ReactNode
  /** Names the close button, for example "Close". */
  closeLabel: string
  /** The element that opens the dialog. Leave out when controlling open yourself. */
  trigger?: ReactNode
  /** Buttons, trailing aligned: secondary first, primary last. */
  footer?: ReactNode
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  size?: 'sm' | 'md' | 'lg'
  className?: string
  children?: ReactNode
}

const widths = { sm: 'max-w-[400px]', md: 'max-w-[520px]', lg: 'max-w-reading' } as const

export function Dialog({
  title,
  description,
  closeLabel,
  trigger,
  footer,
  open,
  defaultOpen,
  onOpenChange,
  size = 'md',
  className,
  children,
}: DialogProps) {
  return (
    <DialogPrimitive.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger !== undefined ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <MotionStyles />
        <DialogPrimitive.Overlay className={overlayClass}>
          <DialogPrimitive.Content
            {...(description === undefined ? { 'aria-describedby': undefined } : {})}
            className={cx(floatingSurface, motionClass.layerIn, 'relative w-full p-6 outline-none', widths[size], className)}
          >
            <div className="flex items-start justify-between gap-4">
              <DialogPrimitive.Title className="text-card text-ink">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Close asChild>
                <IconButton label={closeLabel} size="sm" className="-me-1 -mt-1">
                  <X aria-hidden size={20} strokeWidth={1.75} />
                </IconButton>
              </DialogPrimitive.Close>
            </div>
            {description !== undefined ? (
              <DialogPrimitive.Description className="mt-2 text-body text-ink-2">{description}</DialogPrimitive.Description>
            ) : null}
            {children !== undefined ? <div className="mt-6">{children}</div> : null}
            {footer !== undefined ? <div className="mt-8 flex flex-wrap justify-end gap-3">{footer}</div> : null}
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

/** Wrap a button in a dialog footer or body to close the dialog when pressed. */
export function DialogClose({ children }: { children: ReactNode }) {
  return <DialogPrimitive.Close asChild>{children}</DialogPrimitive.Close>
}
