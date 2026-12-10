'use client'

import { Button, Field, Input, RadioGroup, Select, Textarea, useToast } from '@identlayer/ui'
import { CircleAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { refusedNameFields } from '@/config/name-refusals'
import type { ActionResult } from '@/server/action-result'

type Base = {
  name: string
  label: string
  hint?: string
  /** Shown when the field is left empty. Set it to make the field required. */
  required?: string
  optionalLabel?: string
  defaultValue?: string
  /**
   * Words that follow another field's value, such as a name field whose
   * label reads "Brokerage name" or "Developer name" after a radio choice.
   * Keyed by that field's value; anything not given keeps the field's own.
   */
  follows?: { field: string; by: Record<string, { label?: string; hint?: string; required?: string }> }
}
export type AccountFieldSpec =
  | (Base & { kind: 'text'; type?: 'text' | 'email' | 'password'; mono?: boolean; maxLength?: number; autoComplete?: string; inputMode?: 'numeric' })
  | (Base & { kind: 'textarea'; rows?: number; maxLength?: number })
  | (Base & { kind: 'radio'; options: { value: string; label: string; hint?: string; disabled?: boolean }[] })
  | (Base & { kind: 'select'; options: { value: string; label: string }[]; placeholder: string })

export type AccountValues = Record<string, string>

/** The words for each refusal a use-case can give. A screen shows its own words for a code, never the server's. */
export type AccountErrorWords = Record<'invalid_input' | 'not_permitted' | 'not_found' | 'blocked' | 'conflict' | 'not_configured' | 'error', string> & {
  /** Shown, in place of invalid_input and under the field, when a name was refused (config/name-refusals; words pass). */
  name_refused?: string
}

export type AccountFormProps = {
  action: (values: AccountValues) => Promise<ActionResult<unknown>>
  fields: readonly AccountFieldSpec[]
  submit: string
  submitting: string
  /** The toast after it worked, in the action's own words. */
  done: string
  errors: AccountErrorWords
  /** Where to go after it worked. Leave out to stay and reload the data. */
  next?: string
  /** Go where the action says (`data.next`, an address on this site), for sign-in, where the server decides. */
  followNext?: boolean
  /** Values sent with every submit that the person does not type, such as the factor being set up. Never trusted by the server. */
  hidden?: AccountValues
  /** Clear the fields after it worked, for forms that add one thing at a time. */
  resetOnDone?: boolean
  /** A second button beside the submit button, for example "Back". */
  secondary?: ReactNode
  /** The submit button's weight. Secondary for a form that is not the page's main action. */
  submitVariant?: 'primary' | 'secondary'
  testId?: string
  className?: string
}

function initial(fields: readonly AccountFieldSpec[]): AccountValues {
  return Object.fromEntries(fields.map((field) => [field.name, field.defaultValue ?? '']))
}

/**
 * One form for the account screens: sign-up, setup, billing, the platform
 * team and the desk. It checks required fields, runs the server action, shows
 * a refusal in the screen's own words, says what changed, then moves on or
 * reloads. It holds no copy: a client component gets its words as props.
 */
export function AccountForm({ action, fields, submit, submitting, done, errors, next, followNext, hidden, resetOnDone, secondary, submitVariant = 'primary', testId, className }: AccountFormProps) {
  const formId = useId()
  const router = useRouter()
  const { toast } = useToast()
  const [values, setValues] = useState<AccountValues>(() => initial(fields))
  const [missing, setMissing] = useState<Record<string, string>>({})
  /* Fields the server refused as names, with the screen's words for it (words pass). */
  const [refusedNames, setRefusedNames] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<{ message: string; details: readonly string[] } | null>(null)
  const [pending, setPending] = useState(false)

  const set = (name: string, value: string) => {
    setValues((current) => ({ ...current, [name]: value }))
    setRefusedNames((current) => {
      if (!(name in current)) return current
      const { [name]: _dropped, ...rest } = current
      return rest
    })
    setMissing((current) => {
      if (!(name in current)) return current
      const { [name]: _dropped, ...rest } = current
      return rest
    })
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const problems: Record<string, string> = {}
    for (const field of fields) {
      const required = wordsFor(field, values).required
      if (required !== undefined && (values[field.name] ?? '').trim() === '') problems[field.name] = required
    }
    setMissing(problems)
    setRefusedNames({})
    setFailure(null)
    if (Object.keys(problems).length > 0) return
    setPending(true)
    try {
      const result = await action({ ...values, ...hidden })
      if (result.ok) {
        toast({ title: done })
        if (resetOnDone) setValues(initial(fields))
        const told = followNext === true ? nextFrom(result.data) : null
        if (told !== null) router.push(told)
        else if (next !== undefined) router.push(next)
        else router.refresh()
      } else {
        const refused = result.code === 'invalid_input' && errors.name_refused !== undefined ? refusedNameFields(result.details).filter((name) => fields.some((field) => field.name === name)) : []
        if (refused.length > 0 && errors.name_refused !== undefined) {
          const message = errors.name_refused
          setRefusedNames(Object.fromEntries(refused.map((name) => [name, message])))
          setFailure({ message, details: [] })
        } else setFailure({ message: errors[result.code as keyof AccountErrorWords] ?? errors.error, details: result.code === 'blocked' ? result.details : [] })
      }
    } catch {
      setFailure({ message: errors.error, details: [] })
    } finally {
      setPending(false)
    }
  }

  return (
    <form id={formId} onSubmit={onSubmit} noValidate className={className ?? 'flex max-w-reading flex-col gap-6'} data-testid={testId}>
      {fields.map((field) => {
        const words = wordsFor(field, values)
        const shared = { label: words.label, hint: words.hint, error: refusedNames[field.name] ?? (missing[field.name] === undefined ? undefined : (words.required ?? missing[field.name])), required: words.required !== undefined, optionalLabel: field.optionalLabel }
        const value = values[field.name] ?? ''
        switch (field.kind) {
          case 'text':
            return (
              <Field key={field.name} {...shared}>
                <Input
                  name={field.name}
                  type={field.type ?? 'text'}
                  value={value}
                  mono={field.mono}
                  maxLength={field.maxLength}
                  inputMode={field.inputMode}
                  autoComplete={field.autoComplete ?? 'off'}
                  onChange={(change) => set(field.name, change.target.value)}
                />
              </Field>
            )
          case 'textarea':
            return (
              <Field key={field.name} {...shared}>
                <Textarea name={field.name} value={value} rows={field.rows ?? 4} maxLength={field.maxLength} onChange={(change) => set(field.name, change.target.value)} />
              </Field>
            )
          case 'radio':
            return (
              <Field key={field.name} {...shared} group>
                <RadioGroup name={field.name} value={value} options={field.options} onValueChange={(chosen) => set(field.name, chosen)} />
              </Field>
            )
          case 'select':
            return (
              <Field key={field.name} {...shared}>
                <Select name={field.name} value={value === '' ? undefined : value} options={field.options} placeholder={field.placeholder} onValueChange={(chosen) => set(field.name, chosen)} />
              </Field>
            )
        }
      })}
      {failure !== null ? <FormFailure message={failure.message} details={failure.details} /> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={submitVariant} loading={pending} loadingLabel={submitting}>
          {submit}
        </Button>
        {secondary}
      </div>
    </form>
  )
}

/** A field's label, hint and required message, following another field's value when it says so. */
function wordsFor(field: AccountFieldSpec, values: AccountValues): { label: string; hint: string | undefined; required: string | undefined } {
  const chosen = field.follows === undefined ? undefined : field.follows.by[values[field.follows.field] ?? '']
  return { label: chosen?.label ?? field.label, hint: chosen?.hint ?? field.hint, required: field.required === undefined ? undefined : (chosen?.required ?? field.required) }
}

/** An address on this site from an action's answer, or null. Never another site. */
function nextFrom(data: unknown): string | null {
  const next = typeof data === 'object' && data !== null ? (data as { next?: unknown }).next : undefined
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : null
}

/** A refusal, in the screen's words, with the use-case's reasons when it was blocked. */
export function FormFailure({ message, details = [] }: { message: string; details?: readonly string[] }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700" data-testid="form-error">
      <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
      <div className="flex min-w-0 flex-col gap-2">
        <p>{message}</p>
        {details.length > 0 ? (
          <ul className="flex list-disc flex-col gap-1 ps-4 font-normal">
            {details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}
