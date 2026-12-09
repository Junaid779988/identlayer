'use client'

import { Button, Field, Input, useToast } from '@identlayer/ui'
import { CircleAlert, Copy, Mail } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent } from 'react'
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
  errors: Record<string, string>
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Send a party their link by email, or create it to copy into a message. The
 * link is shown once, here, because only its fingerprint is kept.
 */
export function SendLinkPanel({ words, action, testId }: { words: SendLinkWords; action: (email: string | null) => Promise<ActionResult<{ url: string; expiresAt: string }>>; testId?: string }) {
  const router = useRouter()
  const { toast } = useToast()
  const urlId = useId()
  const [email, setEmail] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState<'send' | 'create' | null>(null)
  const [url, setUrl] = useState<string | null>(null)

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
      {url !== null ? (
        <div className="flex flex-col gap-2 rounded-evidence bg-mist p-4" data-testid="link-ready">
          <label htmlFor={urlId} className="text-label text-ink">
            {words.ready}
          </label>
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
