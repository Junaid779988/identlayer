'use client'

import { ICON_SIZE, Button, Checkbox, Dialog, DialogClose, Field, Input, useToast } from '@identlayer/ui'
import { CircleAlert, Copy, KeyRound, RefreshCw, Send, Webhook } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import type { ActionResult } from '@/server/action-result'

type Errors = Record<string, string>

function errorText(errors: Errors, code: string): string {
  return errors[code] ?? errors['error'] ?? ''
}

/** The detail the use-case gave for one field ("url: ..."), without the field name. */
function fieldDetail(details: readonly string[], field: string): string | null {
  const found = details.find((detail) => detail.startsWith(`${field}:`))
  return found === undefined ? null : found.slice(field.length + 1).trim()
}

function Failure({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700">
      <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
      <p>{children}</p>
    </div>
  )
}

/* Shown once --------------------------------------------------------------- */

export type SecretWords = { label: string; shownOnce: string; copy: string; copied: string; copyFailed: string; done: string }

/** A key or signing secret, shown once with a copy button. "I have copied it" puts it away for good. */
function ShownOnce({ value, words, testId, onDone }: { value: string; words: SecretWords; testId: string; onDone: () => void }) {
  const { toast } = useToast()
  const id = useId()
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      toast({ title: words.copied })
    } catch {
      toast({ title: words.copyFailed, tone: 'problem' })
      document.getElementById(id)?.focus()
    }
  }
  return (
    <div className="flex flex-col gap-3 rounded-evidence bg-mist p-4" data-testid={testId}>
      <label htmlFor={id} className="text-label text-ink">
        {words.label}
      </label>
      <p className="text-label font-normal text-ink-2">{words.shownOnce}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input id={id} value={value} readOnly mono className="min-w-0 flex-1" data-testid={`${testId}-value`} onFocus={(event) => event.currentTarget.select()} />
        <Button type="button" variant="secondary" icon={<Copy aria-hidden size={20} strokeWidth={1.75} />} onClick={() => void copy()}>
          {words.copy}
        </Button>
      </div>
      <div>
        <Button type="button" variant="quiet" onClick={onDone}>
          {words.done}
        </Button>
      </div>
    </div>
  )
}

/* Keys --------------------------------------------------------------------- */

export type CreateKeyWords = {
  name: string
  nameHint: string
  nameRequired: string
  nameTaken: string
  scopes: string
  scopesHint: string
  scopesRequired: string
  submit: string
  submitting: string
  created: string
  secret: SecretWords
  errors: Errors
}

export function CreateKeyForm({
  words,
  scopes,
  action,
}: {
  words: CreateKeyWords
  scopes: readonly { value: string; label: string }[]
  action: (input: { name: string; scopes: string[] }) => Promise<ActionResult<{ id: string; token: string }>>
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [nameProblem, setNameProblem] = useState<string | null>(null)
  const [scopeProblem, setScopeProblem] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [token, setToken] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const missingName = name.trim() === ''
    const missingScopes = chosen.length === 0
    setNameProblem(missingName ? words.nameRequired : null)
    setScopeProblem(missingScopes ? words.scopesRequired : null)
    if (missingName || missingScopes) return
    setFailure(null)
    setPending(true)
    try {
      const result = await action({ name: name.trim(), scopes: chosen })
      if (result.ok) {
        setToken(result.data.token)
        setName('')
        setChosen([])
        toast({ title: words.created })
        router.refresh()
      } else if (result.code === 'conflict') setNameProblem(words.nameTaken)
      else setFailure(errorText(words.errors, result.code))
    } catch {
      setFailure(errorText(words.errors, 'error'))
    } finally {
      setPending(false)
    }
  }

  if (token !== null) return <ShownOnce value={token} words={words.secret} testId="new-key" onDone={() => setToken(null)} />
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6" data-testid="create-key">
      <Field label={words.name} hint={words.nameHint} error={nameProblem ?? undefined}>
        <Input name="name" value={name} maxLength={80} autoComplete="off" onChange={(change) => (setName(change.target.value), setNameProblem(null))} />
      </Field>
      <Field label={words.scopes} hint={words.scopesHint} error={scopeProblem ?? undefined} group>
        <div className="flex flex-col gap-2">
          {scopes.map((scope) => (
            <Checkbox
              key={scope.value}
              name="scopes"
              value={scope.value}
              label={scope.label}
              hint={<span className="font-mono">{scope.value}</span>}
              checked={chosen.includes(scope.value)}
              onCheckedChange={(checked) => (setChosen((now) => (checked === true ? [...now, scope.value] : now.filter((item) => item !== scope.value))), setScopeProblem(null))}
            />
          ))}
        </div>
      </Field>
      {failure !== null ? <Failure>{failure}</Failure> : null}
      <div>
        <Button type="submit" icon={<KeyRound aria-hidden size={20} strokeWidth={1.75} />} loading={pending} loadingLabel={words.submitting}>
          {words.submit}
        </Button>
      </div>
    </form>
  )
}

export type ConfirmWords = { trigger: string; title: string; body: string; confirm: string; pending: string; done: string; cancel: string; close: string; errors: Errors }

/** A quiet destructive button that asks first: "Revoke", "Turn off". */
export function ConfirmButton({ words, action, testId }: { words: ConfirmWords; action: () => Promise<ActionResult<unknown>>; testId: string }) {
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function confirm() {
    if (pending) return
    setPending(true)
    setFailure(null)
    try {
      const result = await action()
      if (result.ok) {
        setOpen(false)
        toast({ title: words.done })
        router.refresh()
      } else setFailure(errorText(words.errors, result.code))
    } catch {
      setFailure(errorText(words.errors, 'error'))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (setOpen(next), setFailure(null))}
      title={words.title}
      description={words.body}
      closeLabel={words.close}
      size="sm"
      trigger={
        <Button type="button" variant="destructive-quiet" size="sm" data-testid={testId}>
          {words.trigger}
        </Button>
      }
      footer={
        <>
          <DialogClose>
            <Button type="button" variant="secondary">
              {words.cancel}
            </Button>
          </DialogClose>
          <Button type="button" variant="primary" loading={pending} loadingLabel={words.pending} onClick={() => void confirm()} data-testid={`${testId}-confirm`}>
            {words.confirm}
          </Button>
        </>
      }
    >
      {failure !== null ? <Failure>{failure}</Failure> : undefined}
    </Dialog>
  )
}

/* Webhooks ----------------------------------------------------------------- */

export type CreateEndpointWords = {
  url: string
  urlHint: string
  urlRequired: string
  events: string
  eventsRequired: string
  note: string
  noteHint: string
  submit: string
  submitting: string
  created: string
  secret: SecretWords
  errors: Errors
}

export function CreateEndpointForm({
  words,
  events,
  action,
}: {
  words: CreateEndpointWords
  events: readonly { value: string; label: string; hint: string }[]
  action: (input: { url: string; events: string[]; description: string | null }) => Promise<ActionResult<{ id: string; secret: string }>>
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [url, setUrl] = useState('')
  const [note, setNote] = useState('')
  const [chosen, setChosen] = useState<string[]>(() => events.map((event) => event.value))
  const [urlProblem, setUrlProblem] = useState<string | null>(null)
  const [eventProblem, setEventProblem] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [secret, setSecret] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const missingUrl = url.trim() === ''
    const missingEvents = chosen.length === 0
    setUrlProblem(missingUrl ? words.urlRequired : null)
    setEventProblem(missingEvents ? words.eventsRequired : null)
    if (missingUrl || missingEvents) return
    setFailure(null)
    setPending(true)
    try {
      const result = await action({ url: url.trim(), events: chosen, description: note.trim() === '' ? null : note.trim() })
      if (result.ok) {
        setSecret(result.data.secret)
        setUrl('')
        setNote('')
        toast({ title: words.created })
        router.refresh()
      } else {
        const detail = result.code === 'invalid_input' ? fieldDetail(result.details, 'url') : null
        if (detail !== null) setUrlProblem(detail.charAt(0).toUpperCase() + detail.slice(1))
        else setFailure(errorText(words.errors, result.code))
      }
    } catch {
      setFailure(errorText(words.errors, 'error'))
    } finally {
      setPending(false)
    }
  }

  if (secret !== null) return <ShownOnce value={secret} words={words.secret} testId="new-secret" onDone={() => setSecret(null)} />
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6" data-testid="create-endpoint">
      <Field label={words.url} hint={words.urlHint} error={urlProblem ?? undefined}>
        <Input name="url" type="url" inputMode="url" mono value={url} maxLength={2048} autoComplete="off" onChange={(change) => (setUrl(change.target.value), setUrlProblem(null))} />
      </Field>
      <Field label={words.events} error={eventProblem ?? undefined} group>
        <div className="flex flex-col gap-2">
          {events.map((item) => (
            <Checkbox
              key={item.value}
              name="events"
              value={item.value}
              label={item.label}
              hint={item.hint}
              checked={chosen.includes(item.value)}
              onCheckedChange={(checked) => (setChosen((now) => (checked === true ? [...now, item.value] : now.filter((value) => value !== item.value))), setEventProblem(null))}
            />
          ))}
        </div>
      </Field>
      <Field label={words.note} hint={words.noteHint}>
        <Input name="description" value={note} maxLength={200} autoComplete="off" onChange={(change) => setNote(change.target.value)} />
      </Field>
      {failure !== null ? <Failure>{failure}</Failure> : null}
      <div>
        <Button type="submit" icon={<Webhook aria-hidden size={20} strokeWidth={1.75} />} loading={pending} loadingLabel={words.submitting}>
          {words.submit}
        </Button>
      </div>
    </form>
  )
}

export type RunWords = { label: string; pending: string; errors: Errors }

/** "Check for new events": says how many it found. */
export function CheckNowButton({ words, action }: { words: RunWords; action: () => Promise<ActionResult<{ events: number; message: string }>> }) {
  const router = useRouter()
  const { toast } = useToast()
  const [pending, setPending] = useState(false)
  async function run() {
    if (pending) return
    setPending(true)
    try {
      const result = await action()
      if (result.ok) {
        toast({ title: result.data.message })
        router.refresh()
      } else toast({ title: errorText(words.errors, result.code), tone: 'problem' })
    } catch {
      toast({ title: errorText(words.errors, 'error'), tone: 'problem' })
    } finally {
      setPending(false)
    }
  }
  return (
    <Button type="button" variant="secondary" icon={<RefreshCw aria-hidden size={20} strokeWidth={1.75} />} loading={pending} loadingLabel={words.pending} onClick={() => void run()} data-testid="check-now">
      {words.label}
    </Button>
  )
}

/** "Send again" on one delivery. */
export function RedeliverButton({ words, failed, sent, action }: { words: RunWords; failed: string; sent: string; action: () => Promise<ActionResult<{ state: string }>> }) {
  const router = useRouter()
  const { toast } = useToast()
  const [pending, setPending] = useState(false)
  async function run() {
    if (pending) return
    setPending(true)
    try {
      const result = await action()
      if (result.ok) {
        toast(result.data.state === 'delivered' ? { title: sent } : { title: failed, tone: 'problem' })
        router.refresh()
      } else toast({ title: errorText(words.errors, result.code), tone: 'problem' })
    } catch {
      toast({ title: errorText(words.errors, 'error'), tone: 'problem' })
    } finally {
      setPending(false)
    }
  }
  return (
    <Button type="button" variant="secondary" size="sm" icon={<Send aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />} loading={pending} loadingLabel={words.pending} onClick={() => void run()} data-testid="redeliver">
      {words.label}
    </Button>
  )
}
