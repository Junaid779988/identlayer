'use client'

/**
 * The "Book a walkthrough" form. A client component because it checks the
 * fields as you send, keeps what you typed, and moves the focus to the first
 * problem; it still posts without script, through the same server action.
 *
 * It holds no copy: every word arrives as a prop from the server page.
 * The licence choice is native radio inputs drawn as chips, so it submits
 * before (and without) hydration.
 */
import { Field, Input, Textarea } from '@identlayer/ui'
import { CircleAlert } from 'lucide-react'
import { useActionState, useEffect, useRef, useState, type FormEvent } from 'react'
import { checkWalkthrough, FIELD_ORDER, LICENCES, LIMITS, type Licence, type WalkthroughField, type WalkthroughProblem, type WalkthroughState } from './walkthrough'

export type WalkthroughWords = {
  label: string
  name: string
  email: string
  organisation: string
  licence: string
  licenceHint: string
  licenceOptions: Record<Licence, string>
  deals: string
  topics: string
  optional: string
  trap: string
  submit: string
  submitting: string
  errors: {
    name: string
    email: string
    organisation: string
    licence: string
    deals: string
    topics: string
    long: Record<'name' | 'organisation', string>
    summary: string
    closed: string
    failed: string
  }
  sent: { title: string; body: string; again: string }
}

type Problems = Partial<Record<WalkthroughField, WalkthroughProblem>>

function wordFor(words: WalkthroughWords, field: WalkthroughField, problem: WalkthroughProblem | undefined): string | undefined {
  if (problem === undefined) return undefined
  if (problem === 'long' && (field === 'name' || field === 'organisation')) return words.errors.long[field]
  return words.errors[field]
}

export function WalkthroughForm({ words, action }: { words: WalkthroughWords; action: (state: WalkthroughState, form: FormData) => Promise<WalkthroughState> }) {
  const [state, formAction, pending] = useActionState(action, { status: 'idle' } as WalkthroughState)
  const [local, setLocal] = useState<Problems | null>(null)
  const [dismissed, setDismissed] = useState<WalkthroughState | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const sentRef = useRef<HTMLDivElement>(null)

  const serverProblems: Problems = state.status === 'invalid' ? state.problems : {}
  const problems: Problems = local ?? serverProblems
  const values = state.status === 'invalid' || state.status === 'closed' || state.status === 'failed' ? state.values : {}
  const hasProblems = Object.keys(problems).length > 0

  /* After the server answers: focus the first problem, or the confirmation. */
  useEffect(() => {
    if (state.status === 'sent') {
      sentRef.current?.focus()
      return
    }
    if (state.status === 'invalid') focusFirst(state.problems)
  }, [state])

  function focusFirst(found: Problems) {
    const first = FIELD_ORDER.find((field) => found[field] !== undefined)
    if (first === undefined) return
    const node = formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)
    node?.focus()
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget)
    const check = checkWalkthrough(Object.fromEntries(data.entries()))
    if (!check.ok) {
      event.preventDefault()
      setLocal(check.problems)
      focusFirst(check.problems)
      return
    }
    setLocal(null)
  }

  /* Once a field has been fixed, its message goes as soon as the value is good. */
  function onChange(event: FormEvent<HTMLFormElement>) {
    if (!hasProblems) return
    const check = checkWalkthrough(Object.fromEntries(new FormData(event.currentTarget).entries()))
    const next: Problems = {}
    if (!check.ok) for (const field of FIELD_ORDER) if (problems[field] !== undefined && check.problems[field] !== undefined) next[field] = check.problems[field]
    setLocal(next)
  }

  if (state.status === 'sent' && dismissed !== state) {
    return (
      <div ref={sentRef} tabIndex={-1} role="status" className="mk-ct-sent" data-testid="walkthrough-sent">
        <svg viewBox="0 0 48 48" width={48} height={48} aria-hidden className="mk-ct-sent-mark">
          <circle cx="24" cy="24" r="23" className="mk-ct-sent-disc" />
          <path d="m14.5 24.5 6.5 6.5 13-14" pathLength={1} className="mk-ct-sent-tick" />
        </svg>
        <h2 className="mk-ct-sent-title">{words.sent.title}</h2>
        <p className="mk-ct-sent-body">{words.sent.body}</p>
        <button type="button" className="mk-arrow mk-ct-again" onClick={() => setDismissed(state)}>
          {words.sent.again}
        </button>
      </div>
    )
  }

  const notice = hasProblems ? words.errors.summary : state.status === 'closed' ? words.errors.closed : state.status === 'failed' ? words.errors.failed : null

  return (
    <form
      ref={formRef}
      key={dismissed === state ? 'again' : state.status}
      action={formAction}
      onSubmit={onSubmit}
      onChange={onChange}
      noValidate
      aria-label={words.label}
      className="mk-ct-form"
      data-testid="walkthrough-form"
    >
      {notice !== null ? (
        <p role="alert" className="mk-ct-notice">
          <CircleAlert aria-hidden size={20} strokeWidth={1.75} />
          <span>{notice}</span>
        </p>
      ) : null}

      <div className="mk-ct-pair">
        <Field label={words.name} error={wordFor(words, 'name', problems.name)} required>
          <Input name="name" autoComplete="name" maxLength={LIMITS.name} defaultValue={values['name']} />
        </Field>
        <Field label={words.email} error={wordFor(words, 'email', problems.email)} required>
          <Input name="email" type="email" autoComplete="email" inputMode="email" maxLength={LIMITS.email} defaultValue={values['email']} />
        </Field>
      </div>

      <Field label={words.organisation} error={wordFor(words, 'organisation', problems.organisation)} required>
        <Input name="organisation" autoComplete="organization" maxLength={LIMITS.organisation} defaultValue={values['organisation']} />
      </Field>

      <fieldset className="mk-ct-licence" aria-describedby="ct-licence-hint ct-licence-error" aria-invalid={problems.licence !== undefined || undefined}>
        <legend className="mk-ct-legend">{words.licence}</legend>
        <p id="ct-licence-hint" className="mk-ct-hint">
          {words.licenceHint}
        </p>
        <div className="mk-ct-chips">
          {LICENCES.map((licence) => (
            <label key={licence} className="mk-ct-chip">
              <input type="radio" name="licence" value={licence} defaultChecked={values['licence'] === licence} required />
              <span>{words.licenceOptions[licence]}</span>
            </label>
          ))}
        </div>
        {problems.licence !== undefined ? (
          <p id="ct-licence-error" className="mk-ct-error">
            <CircleAlert aria-hidden size={20} strokeWidth={1.75} />
            <span>{words.errors.licence}</span>
          </p>
        ) : null}
      </fieldset>

      <Field label={words.deals} optionalLabel={words.optional} error={wordFor(words, 'deals', problems.deals)} className="mk-ct-deals">
        <Input name="deals" inputMode="numeric" autoComplete="off" maxLength={7} defaultValue={values['deals']} />
      </Field>

      <Field label={words.topics} optionalLabel={words.optional} error={wordFor(words, 'topics', problems.topics)}>
        <Textarea name="topics" rows={4} maxLength={LIMITS.topics} defaultValue={values['topics']} />
      </Field>

      {/* For scripts that fill every field. Hidden from people and from assistive technology. */}
      <div className="mk-ct-trap" aria-hidden>
        <label>
          {words.trap}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="mk-ct-send">
        <button type="submit" className="mk-btn mk-btn-primary" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? words.submitting : words.submit}
        </button>
      </div>
    </form>
  )
}
