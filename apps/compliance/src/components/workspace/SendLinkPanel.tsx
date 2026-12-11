'use client'

import { Button, Field, Input, useToast } from '@identlayer/ui'
import { ChevronDown, CircleAlert, Copy, Mail } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent } from 'react'
import { formatDate } from '@/i18n/format'
import type { ActionResult } from '@/server/action-result'

export type SendLinkWords = {
  email: string
  emailHint: string
  emailRequired: string
  emailInvalid: string
  send: string
  sending: string
  sent: string
  create: string
  creating: string
  created: string
  copy: string
  copied: string
  copyFailed: string
  ready: string
  readyHint: string
  /** "This link works until {date}." with `{date}` left in, filled here with the created link's own expiry. */
  readyUntil: string
  errors: Record<string, string>
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * The line under a link just created (doors pass, 11 December 2026): when
 * that link stops working, from the instant createPartyLink gave it
 * (`expiresAt`), as a Dubai date (formatDate). The panel's description names
 * when a link sent now would expire; this repeats the created link's own.
 */
export function linkReadyUntil(template: string, expiresAt: string): string {
  return template.replace('{date}', formatDate(expiresAt))
}

/**
 * Send a party their link by email, or create it to copy into a message. The
 * link is shown once, here, because only its fingerprint is kept.
 *
 * The panel stays at one place in the page whatever the party's stage, and
 * opens and closes itself. When sending a link moves the party from "Link not
 * sent" to "Completing steps", the page refreshes and the panel becomes the
 * folded "Send a new link"; because it is the same component, the link just
 * created stays on screen to copy instead of vanishing with a remount.
 */
export function SendLinkPanel({
  words,
  action,
  testId,
  title,
  description,
  folded,
}: {
  words: SendLinkWords
  action: (email: string | null) => Promise<ActionResult<{ url: string; expiresAt: string }>>
  testId?: string
  title: string
  description: string
  /** True when the party already has a working link: the panel starts closed behind its title. */
  folded: boolean
}) {
  const router = useRouter()
  const { toast } = useToast()
  const urlId = useId()
  const [email, setEmail] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState<'send' | 'create' | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [expiresAt, setExpiresAt] = useState<string | null>(null)
  const [opened, setOpened] = useState(false)
  const panelId = useId()
  const open = !folded || opened || url !== null

  async function run(mode: 'send' | 'create') {
    if (pending !== null) return
    setFailure(null)
    if (mode === 'send') {
      if (email.trim() === '') return setProblem(words.emailRequired)
      if (!EMAIL.test(email.trim())) return setProblem(words.emailInvalid)
    }
    setProblem(null)
    setPending(mode)
    try {
      const result = await action(mode === 'send' ? email.trim() : null)
      if (result.ok) {
        setUrl(result.data.url)
        setExpiresAt(result.data.expiresAt)
        toast({ title: mode === 'send' ? words.sent : words.created })
        if (mode === 'send') setEmail('')
        router.refresh()
      } else {
        setFailure(words.errors[result.code] ?? words.errors['error'] ?? '')
      }
    } catch {
      setFailure(words.errors['error'] ?? '')
    } finally {
      setPending(null)
    }
  }

  async function copy() {
    if (url === null) return
    try {
      await navigator.clipboard.writeText(url)
      toast({ title: words.copied })
    } catch {
      toast({ title: words.copyFailed, tone: 'problem' })
      document.getElementById(urlId)?.focus()
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void run('send')
  }

  return (
    <div className="flex flex-col gap-4" data-testid={testId}>
      {folded ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpened((value) => !value)}
          className="inline-flex min-h-11 items-center gap-2 self-start rounded-control text-label font-medium text-cobalt-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500 md:min-h-10"
        >
          {title}
          <ChevronDown aria-hidden size={20} strokeWidth={1.75} className={open ? 'rotate-180' : undefined} />
        </button>
      ) : (
        <h4 className="text-body font-medium text-ink">{title}</h4>
      )}
      <div id={panelId} hidden={!open} className="flex flex-col gap-4">
        <p className="text-label font-normal text-ink-2">{description}</p>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field label={words.email} hint={words.emailHint} error={problem ?? undefined}>
            <Input name="email" type="email" inputMode="email" autoComplete="off" value={email} onChange={(change) => (setEmail(change.target.value), setProblem(null))} />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" icon={<Mail aria-hidden size={20} strokeWidth={1.75} />} loading={pending === 'send'} loadingLabel={words.sending}>
              {words.send}
            </Button>
            <Button type="button" variant="secondary" onClick={() => void run('create')} loading={pending === 'create'} loadingLabel={words.creating}>
              {words.create}
            </Button>
          </div>
        </form>
        {failure !== null ? (
          <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700">
            <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
            <p>{failure}</p>
          </div>
        ) : null}
      </div>
      {url !== null ? (
        <div className="flex flex-col gap-2 rounded-evidence bg-mist p-4" data-testid="link-ready">
          <label htmlFor={urlId} className="text-label text-ink">
            {words.ready}
          </label>
          {expiresAt !== null ? (
            <p className="text-label font-normal text-ink" data-testid="link-ready-until">
              {linkReadyUntil(words.readyUntil, expiresAt)}
            </p>
          ) : null}
          <p className="text-label font-normal text-ink-2">{words.readyHint}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input id={urlId} value={url} readOnly mono className="min-w-0 flex-1" onFocus={(event) => event.currentTarget.select()} />
            <Button type="button" variant="secondary" icon={<Copy aria-hidden size={20} strokeWidth={1.75} />} onClick={() => void copy()}>
              {words.copy}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
