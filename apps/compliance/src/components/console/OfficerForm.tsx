'use client'

import { Button, Checkbox, DecisionCard, Field, Input, RadioGroup, Select, Textarea, useToast } from '@identlayer/ui'
import { CircleAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { refusedNameFields } from '@/config/name-refusals'
import type { ActionResult } from '@/server/action-result'
import { Pick } from './Pick'
import type { PickOption } from './pick-filter'

type Base = {
  name: string
  label: string
  hint?: string
  /** Shown when the field is left empty. Set it to make the field required. */ required?: string
  /** Shown only while another field holds one of these values (a nationality for a person only; countries pass). Hidden, it is sent empty and never required. */
  shownWhen?: { field: string; values: readonly string[] }
}
export type FormFieldSpec =
  | (Base & { kind: 'textarea'; rows?: number; maxLength?: number })
  | (Base & { kind: 'text'; mono?: boolean; maxLength?: number })
  | (Base & { kind: 'date'; defaultValue?: string; max?: string })
  | (Base & { kind: 'radio'; options: { value: string; label: string; hint?: string; disabled?: boolean }[]; defaultValue?: string })
  | (Base & { kind: 'select'; options: { value: string; label: string }[]; placeholder: string; optionalLabel?: string })
  | (Base & { kind: 'checkboxes'; options: { value: string; label: string }[] })
  /** A long list to choose one from, with a search above it (the M13 red flag picker). */
  | (Base & { kind: 'pick'; options: PickOption[]; words: PickWords })

/** The words of a 'pick' field. `shown` holds {shown} and {total}. */
export type PickWords = { search: string; searchHint: string; shown: string; noMatch: string }

export type FormValues = Record<string, string | string[]>

/** The words for each refusal a use-case can give. A screen shows its own words for a code, never the server's. */
export type FormErrorWords = Record<'invalid_input' | 'not_permitted' | 'not_found' | 'blocked' | 'conflict' | 'not_configured' | 'error', string> & {
  /** Shown, in place of invalid_input and under the field, when a name was refused (config/name-refusals; words pass). */
  name_refused?: string
  /** Shown in the same way when a description of goods was refused by the same check: it is not a name, so it has its own words (round 14). */
  goods_refused?: string
}

export type OfficerFormProps = {
  /** A server action, already bound to the record it is about. */
  action: (values: FormValues) => Promise<ActionResult<unknown>>
  fields: readonly FormFieldSpec[]
  submit: string
  /** Read out while the action runs, for example "Recording decision". */
  submitting: string
  /** The toast after it worked, in the action's own words: "Record decision" gives "Decision recorded". */
  done: string
  errors: FormErrorWords
  /** The screen's words for a refusal the action names (ActionResult `reason`), shown in place of the code's words and the server's details: each share refusal has its own (shares leftovers pass, 11 December 2026). */
  reasons?: Readonly<Record<string, string>>
  /** When set, the form is the page's decision card. */
  card?: { title: string; description?: string }
  /** Shown above the fields inside the card. */
  intro?: ReactNode
  buttonVariant?: 'primary' | 'secondary'
  testId?: string
}

function initial(fields: readonly FormFieldSpec[]): FormValues {
  const values: FormValues = {}
  for (const field of fields) {
    if (field.kind === 'checkboxes') values[field.name] = []
    else if (field.kind === 'radio' || field.kind === 'date') values[field.name] = field.defaultValue ?? ''
    else values[field.name] = ''
  }
  return values
}

/**
 * One form for every officer action in the console. It checks that required
 * fields are filled, runs the server action, shows the refusal in the
 * screen's own words, and on success says what changed and reloads the data.
 * It holds no copy of its own: a client component gets its words as props.
 */
export function OfficerForm({ action, fields, submit, submitting, done, errors, reasons, card, intro, buttonVariant = 'primary', testId }: OfficerFormProps) {
  const formId = useId()
  const router = useRouter()
  const { toast } = useToast()
  const [values, setValues] = useState<FormValues>(() => initial(fields))
  const [missing, setMissing] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<{ message: string; details: readonly string[] } | null>(null)
  const [pending, setPending] = useState(false)

  const set = (name: string, value: string | string[]) => {
    setValues((current) => ({ ...current, [name]: value }))
    setMissing((current) => {
      if (!(name in current)) return current
      const { [name]: _dropped, ...rest } = current
      return rest
    })
  }

  const shown = (field: FormFieldSpec): boolean => {
    if (field.shownWhen === undefined) return true
    const other = values[field.shownWhen.field]
    return typeof other === 'string' && field.shownWhen.values.includes(other)
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const problems: Record<string, string> = {}
    for (const field of fields) {
      if (!shown(field)) continue
      const value = values[field.name]
      if (field.required !== undefined && (typeof value !== 'string' || value.trim() === '')) problems[field.name] = field.required
    }
    setMissing(problems)
    setFailure(null)
    if (Object.keys(problems).length > 0) return
    setPending(true)
    try {
      const result = await action(Object.fromEntries(Object.entries(values).map(([name, value]) => [name, fields.some((field) => field.name === name && !shown(field)) ? '' : value])))
      if (result.ok) {
        toast({ title: done })
        setValues(initial(fields))
        router.refresh()
      } else {
        const refused = result.code === 'invalid_input' && errors.name_refused !== undefined ? refusedNameFields(result.details).filter((name) => fields.some((field) => field.name === name)) : []
        if (refused.length > 0 && errors.name_refused !== undefined) {
          const message = errors.name_refused
          setMissing(Object.fromEntries(refused.map((name) => [name, message])))
          setFailure({ message, details: [] })
        } else if (result.reason !== undefined && reasons?.[result.reason] !== undefined) {
          setFailure({ message: reasons[result.reason] ?? errors.error, details: [] })
        } else {
          const known = (errors as Record<string, string>)[result.code] ?? errors.error
          setFailure({ message: known, details: result.code === 'blocked' ? result.details : [] })
        }
      }
    } catch {
      setFailure({ message: errors.error, details: [] })
    } finally {
      setPending(false)
    }
  }

  const body = (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex max-w-reading flex-col gap-6" data-testid={testId}>
      {intro}
      {fields.map((field) => {
        if (!shown(field)) return null
        const error = missing[field.name]
        const value = values[field.name]
        const text = typeof value === 'string' ? value : ''
        const shared = { label: field.label, hint: field.hint, error, required: field.required !== undefined }
        switch (field.kind) {
          case 'textarea':
            return (
              <Field key={field.name} {...shared}>
                <Textarea name={field.name} value={text} rows={field.rows ?? 4} maxLength={field.maxLength} onChange={(change) => set(field.name, change.target.value)} />
              </Field>
            )
          case 'text':
            return (
              <Field key={field.name} {...shared}>
                <Input name={field.name} value={text} mono={field.mono} maxLength={field.maxLength} autoComplete="off" onChange={(change) => set(field.name, change.target.value)} />
              </Field>
            )
          case 'date':
            return (
              <Field key={field.name} {...shared}>
                <Input name={field.name} type="date" value={text} max={field.max} onChange={(change) => set(field.name, change.target.value)} />
              </Field>
            )
          case 'radio':
            return (
              <Field key={field.name} {...shared} group>
                <RadioGroup name={field.name} value={text} options={field.options} onValueChange={(next) => set(field.name, next)} />
              </Field>
            )
          case 'select':
            return (
              <Field key={field.name} {...shared} optionalLabel={field.optionalLabel}>
                <Select name={field.name} value={text} options={field.options} placeholder={field.placeholder} onValueChange={(next) => set(field.name, next)} />
              </Field>
            )
          case 'pick':
            return (
              <Field key={field.name} {...shared} group>
                <Pick name={field.name} value={text} options={field.options} words={field.words} onValueChange={(next) => set(field.name, next)} />
              </Field>
            )
          case 'checkboxes': {
            const chosen = Array.isArray(value) ? value : []
            return (
              <Field key={field.name} {...shared} group>
                <div className="flex flex-col gap-3">
                  {field.options.map((option) => (
                    <Checkbox
                      key={option.value}
                      label={option.label}
                      checked={chosen.includes(option.value)}
                      onCheckedChange={(checked) => set(field.name, checked === true ? [...chosen, option.value] : chosen.filter((item) => item !== option.value))}
                    />
                  ))}
                </div>
              </Field>
            )
          }
        }
      })}
      {failure !== null ? (
        <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700" data-testid="form-error">
          <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <div className="flex min-w-0 flex-col gap-2">
            <p>{failure.message}</p>
            {failure.details.length > 0 ? (
              <ul className="flex list-disc flex-col gap-1 ps-4 font-normal">
                {failure.details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
    </form>
  )

  const button = (
    <Button type="submit" form={formId} variant={buttonVariant} loading={pending} loadingLabel={submitting}>
      {submit}
    </Button>
  )

  if (card) {
    return (
      <DecisionCard title={card.title} description={card.description} primaryAction={button}>
        {body}
      </DecisionCard>
    )
  }
  /* A form with nothing in it (approve, confirm: no fields, no sentence, no error) is an empty element: no gap is left for it above the button. */
  const empty = fields.length === 0 && intro === undefined && failure === null
  return (
    <div className={empty ? 'flex flex-col' : 'flex flex-col gap-6'}>
      {body}
      <div>{button}</div>
    </div>
  )
}
