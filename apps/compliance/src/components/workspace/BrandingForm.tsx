'use client'

import { BrandScope, Button, Field, Input, resolveBrandAccent, useToast } from '@identlayer/ui'
import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import type { ActionResult } from '@/server/action-result'

export type BrandingWords = {
  accent: string
  accentHint: string
  accentInvalid: string
  preview: string
  previewButton: string
  previewWelcome: string
  applied: string
  fallbackLow: string
  fallbackInvalid: string
  noAccent: string
  save: string
  saving: string
  saved: string
  errors: Record<string, string>
}

const HEX = /^#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/

/**
 * The link pages' accent colour, with a live preview of the welcome card. When
 * white text on the colour fails contrast, the link pages use cobalt, and this
 * says why (brief 6.3).
 */
export function BrandingForm({ words, initial, canManage, action }: { words: BrandingWords; initial: string | null; canManage: boolean; action: (accent: string | null) => Promise<ActionResult<{ accentColour: string | null }>> }) {
  const router = useRouter()
  const { toast } = useToast()
  const [value, setValue] = useState(initial ?? '')
  const [problem, setProblem] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const typed = value.trim()
  /* People type the code with or without its hash. */
  const trimmed = typed === '' || typed.startsWith('#') ? typed : `#${typed}`
  const result = trimmed === '' ? null : resolveBrandAccent(trimmed)
  const note = result === null || result.status === 'default' ? words.noAccent : result.status === 'applied' ? words.applied : result.reason === 'low-contrast' ? words.fallbackLow : words.fallbackInvalid

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !canManage) return
    if (trimmed !== '' && !HEX.test(trimmed)) return setProblem(words.accentInvalid)
    setProblem(null)
    setFailure(null)
    setPending(true)
    try {
      const saved = await action(trimmed === '' ? null : trimmed)
      if (saved.ok) {
        toast({ title: words.saved })
        router.refresh()
      } else setFailure(words.errors[saved.code] ?? words.errors['error'] ?? '')
    } catch {
      setFailure(words.errors['error'] ?? '')
    } finally {
      setPending(false)
    }
  }

  const Icon = result === null || result.status === 'default' ? Info : result.status === 'applied' ? CircleCheck : CircleAlert
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4" data-testid="branding-form">
        <Field label={words.accent} hint={words.accentHint} error={problem ?? undefined} disabled={!canManage}>
          <Input name="accent" mono value={value} maxLength={7} autoComplete="off" disabled={!canManage} onChange={(change) => (setValue(change.target.value), setProblem(null))} />
        </Field>
        <p className="flex items-start gap-2 text-label font-normal text-ink-2" data-testid="accent-note" aria-live="polite">
          <Icon aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <span>{note}</span>
        </p>
        {failure !== null ? (
          <p role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700">
            <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
            <span>{failure}</span>
          </p>
        ) : null}
        {canManage ? (
          <div>
            <Button type="submit" loading={pending} loadingLabel={words.saving}>
              {words.save}
            </Button>
          </div>
        ) : null}
      </form>
      <figure className="flex flex-col gap-3">
        <figcaption className="text-label text-ink">{words.preview}</figcaption>
        <BrandScope accent={trimmed === '' ? null : trimmed} className="rounded-index border border-line bg-canvas p-7">
          <p className="text-card text-ink">{words.previewWelcome}</p>
          <Button type="button" variant="brand" className="pointer-events-none mt-6" tabIndex={-1} aria-hidden>
            {words.previewButton}
          </Button>
        </BrandScope>
      </figure>
    </div>
  )
}
