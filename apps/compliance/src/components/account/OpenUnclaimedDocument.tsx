'use client'

import { Button, ICON_SIZE, Link } from '@identlayer/ui'
import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { formatDateTime } from '@/i18n/format'
import type { ActionResult } from '@/server/action-result'
import { FormFailure, type AccountErrorWords } from './AccountForm'

/**
 * "Open, read only" for one unclaimed officer approval document (leftovers
 * pass, 11 December 2026). The click asks the server for a link, which logs
 * the opening in the organisation's access log first; the link is then shown
 * with the time it stops working (five minutes), and opens in a new tab.
 * Nothing here keeps or removes a document (question 369).
 */
export function OpenUnclaimedDocument({
  label,
  working,
  linkLabel,
  until,
  errors,
  action,
}: {
  label: string
  working: string
  linkLabel: string
  /** Words with `{time}`, the time the link stops working. */
  until: string
  errors: AccountErrorWords
  action: () => Promise<ActionResult<{ url: string; expiresAt: string }>>
}) {
  const [pending, setPending] = useState(false)
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  async function open() {
    setPending(true)
    setFailure(null)
    try {
      const result = await action()
      if (result.ok) setLink(result.data)
      else setFailure(errors[result.code as keyof AccountErrorWords] ?? errors.error)
    } catch {
      setFailure(errors.error)
    } finally {
      setPending(false)
    }
  }

  const time = link === null ? '' : formatDateTime(link.expiresAt)
  return (
    <div className="flex flex-col gap-3" data-testid="unclaimed-open">
      <div className="flex flex-wrap items-center gap-4">
        <Button variant="secondary" size="sm" onClick={open} disabled={pending} data-testid="unclaimed-open-button">
          {pending ? working : label}
        </Button>
        {link !== null ? (
          <Link href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2" data-testid="unclaimed-open-link">
            {linkLabel}
            <ExternalLink aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
          </Link>
        ) : null}
      </div>
      {link !== null ? (
        <p className="text-caption text-ink-2" data-testid="unclaimed-open-until">
          {until.replace('{time}', time)}
        </p>
      ) : null}
      {failure !== null ? <FormFailure message={failure} /> : null}
    </div>
  )
}
