'use client'

import { Button } from '@identlayer/ui'
import { Plus } from 'lucide-react'
import type { MouseEvent } from 'react'

/**
 * The one button of an empty state (brief 6.7) when the form that creates the
 * record is already on the page: a link to the form's id. Without script it is
 * a plain jump to the form. With script it also opens the form when it sits in
 * a closed disclosure, and puts the focus on its first field, so the person
 * can start typing. Words come in as props (only `common` and `system` reach
 * the browser).
 */
export function EmptyStateJump({ target, label, testId }: { target: string; label: string; testId?: string }) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    const element = document.getElementById(target)
    if (element === null) return
    event.preventDefault()
    if (element instanceof HTMLDetailsElement) element.open = true
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
    const field = element.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')
    field?.focus({ preventScroll: true })
  }

  return (
    <Button asChild variant="secondary">
      <a href={`#${target}`} onClick={onClick} data-testid={testId}>
        <Plus aria-hidden size={20} strokeWidth={1.75} />
        {label}
      </a>
    </Button>
  )
}
