'use client'

import { ToastProvider, TooltipProvider } from '@identlayer/ui'
import type { ReactNode } from 'react'
import { messages as t } from './messages'

export function Providers({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <ToastProvider closeLabel={t.meta.dismiss} regionLabel={t.meta.notifications}>
        {children}
      </ToastProvider>
    </TooltipProvider>
  )
}
