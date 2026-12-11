'use client'

/**
 * The walkthrough request on /contact (docs/site/v2/DIRECTION.md, section
 * 10.10). A client component because it checks the fields as you send, keeps
 * what you typed, and moves the focus to the first problem; it still posts
 * without script, through the same server action.
 *
 * It holds no copy: every word arrives as a prop from the server page.
 * Fields are ruled lines, as on a paper form; the licence choice is native
 * radio inputs drawn as rings, so it submits before (and without) hydration.
 * Styles are in ../company/company.css.
 */
import { CircleAlert } from 'lucide-react'
import { useActionState, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { checkWalkthrough, FIELD_ORDER, LICENCES, LIMITS, type Licence, type WalkthroughField, type WalkthroughProblem, type WalkthroughState } from './walkthrough'
import { ICON_SIZE } from '@identlayer/ui'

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
    limited: string
  }
  sent: { title: string; body: string; again: string }
}

type Problems = Partial<Record<WalkthroughField, WalkthroughProblem>>

function wordFor(words: WalkthroughWords, field: WalkthroughField, problem: WalkthroughProblem | undefined): string | undefined {
  if (problem === undefined) return undefined
  if (problem === 'long' && (field === 'name' || field === 'organisation')) return words.errors.long[field]
  return words.errors[field]
}

function Problem({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="ed-ct-error">
      <CircleAlert aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
      <span>{children}</span>
    </p>
  )
}

export function WalkthroughForm({ words, action }: { words: WalkthroughWords; action: (state: WalkthroughState, form: FormData) => Promise<WalkthroughState> }) {
  const [state, formAction, pending] = useActionState(action, { status: 'idle' } as WalkthroughState)
  const [local, setLocal] = useState<Problems | null>(null)
  const [dismissed, setDismissed] = useState<WalkthroughState | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const sentRef = useRef<HTMLDivElement>(null)
  const uid = useId()

  const serverProblems: Problems = state.status === 'invalid' ? state.problems : {}
  const problems: Problems = local ?? serverProblems
  const values = state.status === 'invalid' || state.status === 'closed' || state.status === 'failed' || state.status === 'limited' ? state.values : {}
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
      <div ref={sentRef} tabIndex={-1} role="status" className="ed-ct-sent" data-testid="walkthrough-sent">
        <h2>{words.sent.title}</h2>
        <p>{words.sent.body}</p>
        <button type="button" onClick={() => setDismissed(state)}>
          {words.sent.again}
        </button>
      </div>
    )
  }

  const notice = hasProblems ? words.errors.summary : state.status === 'closed' ? words.errors.closed : state.status === 'failed' ? words.errors.failed : state.status === 'limited' ? words.errors.limited : null
  const id = (field: string) => `${uid}-${field}`

  /** One ruled text field with its label, its optional mark and its problem. */
  function field(name: 'name' | 'email' | 'organisation' | 'deals' | 'topics', input: { label: string; optional?: boolean; half?: boolean; short?: boolean; type?: string; inputMode?: 'email' | 'numeric'; autoComplete: string; maxLength: number }) {
    const problem = wordFor(words, name, problems[name])
    const props = {
      id: id(name),
      name,
      maxLength: input.maxLength,
      autoComplete: input.autoComplete,
      defaultValue: values[name],
      required: !input.optional,
      'aria-invalid': problem !== undefined || undefined,
      'aria-describedby': problem !== undefined ? id(`${name}-problem`) : undefined,
    }
    return (
      <div className={input.half ? 'ed-ct-field ed-ct-half' : 'ed-ct-field'}>
        <label htmlFor={id(name)}>
          {input.label}
          {input.optional ? <span className="ed-ct-opt">{words.optional}</span> : null}
        </label>
        {name === 'topics' ? (
          <textarea {...props} rows={4} />
        ) : (
          <input {...props} type={input.type ?? 'text'} inputMode={input.inputMode} className={input.short ? 'ed-ct-short' : undefined} />
        )}
        {problem !== undefined ? <Problem id={id(`${name}-problem`)}>{problem}</Problem> : null}
      </div>
    )
  }

  return (
    <form
      ref={formRef}
      key={dismissed === state ? 'again' : state.status}
      action={formAction}
      onSubmit={onSubmit}
      onChange={onChange}
      noValidate
      aria-label={words.label}
      className="ed-ct-form"
      data-testid="walkthrough-form"
    >
      {notice !== null ? (
        <p role="alert" className="ed-ct-notice">
          <CircleAlert aria-hidden size={20} strokeWidth={1.75} />
          <span>{notice}</span>
        </p>
      ) : null}

      {field('name', { label: words.name, half: true, autoComplete: 'name', maxLength: LIMITS.name })}
      {field('email', { label: words.email, half: true, type: 'email', inputMode: 'email', autoComplete: 'email', maxLength: LIMITS.email })}
      {field('organisation', { label: words.organisation, autoComplete: 'organization', maxLength: LIMITS.organisation })}

      <fieldset
        className="ed-ct-licence"
        aria-describedby={problems.licence !== undefined ? `${id('licence-hint')} ${id('licence-problem')}` : id('licence-hint')}
        aria-invalid={problems.licence !== undefined || undefined}
      >
        <legend className="ed-ct-legend">{words.licence}</legend>
        <p id={id('licence-hint')} className="ed-ct-hint">
          {words.licenceHint}
        </p>
        <div className="ed-ct-choices">
          {LICENCES.map((licence) => (
            <label key={licence} className="ed-ct-choice">
              <input type="radio" name="licence" value={licence} defaultChecked={values['licence'] === licence} required />
              <span>{words.licenceOptions[licence]}</span>
            </label>
          ))}
        </div>
        {problems.licence !== undefined ? <Problem id={id('licence-problem')}>{words.errors.licence}</Problem> : null}
      </fieldset>

      {field('deals', { label: words.deals, optional: true, short: true, inputMode: 'numeric', autoComplete: 'off', maxLength: 7 })}
      {field('topics', { label: words.topics, optional: true, autoComplete: 'off', maxLength: LIMITS.topics })}

      {/* For scripts that fill every field. Hidden from people and from assistive technology. */}
      <div className="ed-trap" aria-hidden>
        <label>
          {words.trap}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="ed-ct-send">
        <button type="submit" className="ed-btn ed-btn-fill" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? words.submitting : words.submit}
        </button>
      </div>
    </form>
  )
}
