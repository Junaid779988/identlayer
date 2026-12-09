'use client'

import { Button, useToast, type ButtonVariant } from '@identlayer/ui'
import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import type { ActionResult } from '@/server/action-result'
import { FormFailure, type AccountErrorWords } from './AccountForm'

/**
 * One button, one server action. On success it says what changed and moves
 * on (or reloads); a refusal shows under the button in the screen's words.
 * When the action returns a `url`, the browser goes there (checkout, portal).
 */
export function ActionButton({
  action,
  label,
  working,
  done,
  errors,
  next,
  variant = 'primary',
  icon,
  testId,
}: {
  action: () => Promise<ActionResult<unknown>>
  label: string
  working: string
  done?: string
  errors: AccountErrorWords
  next?: string
  variant?: ButtonVariant
  icon?: ReactNode
  testId?: string
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<{ message: string; details: readonly string[] } | null>(null)

  async function run() {
    if (pending) return
    setPending(true)
    setFailure(null)
    try {
      const result = await action()
      if (!result.ok) {
        setFailure({ message: errors[result.code as keyof AccountErrorWords] ?? errors.error, details: result.code === 'blocked' ? result.details : [] })
        return
      }
      const url = typeof result.data === 'object' && result.data !== null && 'url' in result.data ? (result.data as { url: unknown }).url : null
      if (typeof url === 'string') {
        window.location.assign(url)
        return
      }
      if (done !== undefined) toast({ title: done })
      if (next !== undefined) router.push(next)
      else router.refresh()
    } catch {
      setFailure({ message: errors.error, details: [] })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <Button type="button" variant={variant} loading={pending} loadingLabel={working} onClick={run} icon={icon} data-testid={testId}>
        {label}
      </Button>
      {failure !== null ? <FormFailure message={failure.message} details={failure.details} /> : null}
    </div>
  )
}
