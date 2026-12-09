'use client'

import { ToastProvider, TooltipProvider } from '@identlayer/ui'
import type { ReactNode } from 'react'

/** Toasts for the console: every recorded action says what changed (brief 6.7). The words come from the server. */
export function ConsoleProviders({ children, closeLabel, regionLabel }: { children: ReactNode; closeLabel: string; regionLabel: string }) {
  return (
    <TooltipProvider>
      <ToastProvider closeLabel={closeLabel} regionLabel={regionLabel}>
        {children}
      </ToastProvider>
    </TooltipProvider>
  )
}
