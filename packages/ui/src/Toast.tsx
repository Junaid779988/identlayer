'use client'

import * as ToastPrimitive from '@radix-ui/react-toast'
import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { cx } from './cx'
import { floatingSurface } from './cards'
import { IconButton } from './Button'
import { MotionStyles, motionClass } from './motion'

export const TOAST_DURATION_MS = 5000

export type ToastTone = 'changed' | 'problem'

export type ToastInput = {
  /** States what changed, in the action's own words: "Record decision" gives "Decision recorded". */
  title: ReactNode
  description?: ReactNode
  /** "problem" is for something that did not happen; say how to fix it in the description. */
  tone?: ToastTone
  /** One optional follow-up, for example an undo button. */
  action?: { label: string; altText: string; onAction: () => void }
}

type ToastRecord = ToastInput & { id: number; open: boolean }

type ToastContextValue = { toast: (input: ToastInput) => number; dismiss: (id: number) => void }

const ToastContext = createContext<ToastContextValue | null>(null)

/** Returns toast() and dismiss(). Must be used under a ToastProvider. */
export function useToast(): ToastContextValue {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast must be used inside a ToastProvider')
  return value
}

export type ToastProviderProps = {
  children: ReactNode
  /** Names the close button on each toast, for example "Dismiss". */
  closeLabel: string
  /** Names the toast region for assistive technology, for example "Notifications". */
  regionLabel: string
  duration?: number
}

/** Toasts sit in the bottom trailing corner and leave after 5 seconds. */
export function ToastProvider({ children, closeLabel, regionLabel, duration = TOAST_DURATION_MS }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastRecord[]>([])
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.map((item) => (item.id === id ? { ...item, open: false } : item)))
  }, [])

  const toast = useCallback((input: ToastInput) => {
    const id = nextId.current++
    setToasts((list) => [...list, { ...input, id, open: true }])
    return id
  }, [])

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {/*
       * swipeDirection stays the physical "right", the one physical value in
       * this package, because Radix offers nothing logical: @radix-ui/react-toast
       * 1.3.4 (dist/toast.d.ts) declares `SwipeDirection` as exactly "up",
       * "down", "left" and "right" ("Direction of pointer swipe that should
       * close the toast. @defaultValue 'right'"), and the toast does not read
       * the reading direction (no `dir` prop, no @radix-ui/react-direction).
       * The viewport sits on the trailing edge with logical classes (`end-6`),
       * so in the product's one direction, left to right (CLAUDE.md rule 8,
       * English only), a swipe to the right moves a toast off its own edge.
       * Toast.test.ts holds this: it fails if Radix ever adds a logical value.
       */}
      <ToastPrimitive.Provider duration={duration} label={regionLabel} swipeDirection="right">
        {children}
        <MotionStyles />
        {toasts.map((item) => {
          const problem = item.tone === 'problem'
          const Icon = problem ? CircleAlert : CircleCheck
          return (
            <ToastPrimitive.Root
              key={item.id}
              open={item.open}
              type={problem ? 'foreground' : 'background'}
              onOpenChange={(open) => {
                if (open) return
                dismiss(item.id)
                // Drop the record once Radix has finished closing it.
                window.setTimeout(() => setToasts((list) => list.filter((entry) => entry.id !== item.id)), 200)
              }}
              className={cx(floatingSurface, motionClass.layerIn, 'flex items-start gap-3 p-6 data-[state=closed]:hidden')}
            >
              <Icon
                aria-hidden
                size={20}
                strokeWidth={1.75}
                className={cx('mt-[1px] shrink-0', problem ? 'text-declined-700' : 'text-cleared-700')}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <ToastPrimitive.Title className="text-label text-ink">{item.title}</ToastPrimitive.Title>
                {item.description !== undefined ? (
                  <ToastPrimitive.Description className="text-label font-normal text-ink-2">
                    {item.description}
                  </ToastPrimitive.Description>
                ) : null}
                {item.action ? (
                  <ToastPrimitive.Action
                    altText={item.action.altText}
                    onClick={item.action.onAction}
                    className="mt-1 self-start rounded-[2px] text-label text-cobalt-700 underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-cobalt-500"
                  >
                    {item.action.label}
                  </ToastPrimitive.Action>
                ) : null}
              </div>
              <ToastPrimitive.Close asChild>
                <IconButton label={closeLabel} size="sm" className="-me-1 -mt-1">
                  <X aria-hidden size={20} strokeWidth={1.75} />
                </IconButton>
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          )
        })}
        <ToastPrimitive.Viewport className="fixed end-6 bottom-6 z-50 flex w-[min(400px,calc(100vw-48px))] flex-col gap-3 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  )
}
