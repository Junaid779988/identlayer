'use client'

import { useEffect, useMemo, type CSSProperties, type ReactNode } from 'react'
import { resolveBrandAccent, type BrandAccentResult } from './contrast'

export type BrandScopeProps = {
  /** The brokerage accent as a hex colour. Empty means the product default. */
  accent?: string | null
  /** Called with what happened, so settings can tell the owner why a colour was not used. */
  onResolve?: (result: BrandAccentResult) => void
  className?: string
  children: ReactNode
}

/**
 * Sets --brand-accent for everything inside it when the colour carries white
 * text at 4.5:1. Otherwise the scope keeps cobalt and reports the reason.
 */
export function BrandScope({ accent, onResolve, className, children }: BrandScopeProps) {
  const result = useMemo(() => resolveBrandAccent(accent), [accent])

  useEffect(() => {
    onResolve?.(result)
    // Report only when the outcome changes, not when the callback identity does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result])

  const style =
    result.status === 'applied' ? ({ '--brand-accent': result.accent } as CSSProperties) : undefined

  return (
    <div className={className} style={style} data-brand-accent={result.status}>
      {children}
    </div>
  )
}
