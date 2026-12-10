/** The frame every guide drawing sits in: a label over it, and an accessible name for the whole. */
import { ICON_SIZE } from '@identlayer/ui'
import type { ReactNode } from 'react'
import { Label } from '../site/type'

export function Figure({ label, alt, className, children }: { label: ReactNode; alt: string; className?: string; children: ReactNode }) {
  return (
    <figure className={['ed-gfig', className].filter(Boolean).join(' ')} role="img" aria-label={alt}>
      <Label>{label}</Label>
      <div className="ed-gfig-body" aria-hidden>
        {children}
      </div>
    </figure>
  )
}

/** Status inside a drawing: an icon and a word, never colour alone. */
export function Mark({ kind }: { kind: 'yes' | 'no' | 'open' }) {
  return (
    <svg className="ed-gmark" width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      {kind === 'yes' ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : kind === 'no' ? <path d="M7 12h10" /> : <circle cx="12" cy="12" r="8" strokeDasharray="3 3" />}
    </svg>
  )
}
