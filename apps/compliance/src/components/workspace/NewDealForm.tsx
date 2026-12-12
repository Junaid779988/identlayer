'use client'

import { Button, Checkbox, Field, Input, RadioGroup, Select, IconButton, Stepper, useToast } from '@identlayer/ui'
import { ChevronLeft, CircleAlert, Plus, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ActionResult } from '@/server/action-result'
import { parseAmount } from './amount'

type Side = 'buyer' | 'seller'
type Kind = 'individual' | 'company' | 'legal_arrangement'
type Tenure = 'freehold' | 'leasehold' | 'unknown'
type Method = 'bank_transfer' | 'mortgage' | 'cheque' | 'cash' | 'virtual_asset' | 'other'

/** The wizard's steps, in order. They match NEW_DEAL_STEPS on the server. */
export const WIZARD_STEPS = ['property', 'payment', 'parties', 'review'] as const
export type WizardStep = (typeof WIZARD_STEPS)[number]
export type StepCheck = (step: WizardStep, deal: Partial<NewDealInput>) => Promise<ActionResult<{ ok: boolean; fields: string[]; refused?: string[] }>>

export type NewDealInput = {
  type: 'sale' | 'purchase'
  emirate: string
  community: string
  unit: string
  permitOrTitleReference: string | null
  tenure: Tenure
  priceAed: number | null
  expectedPaymentMethods: Method[]
  parties: { side: Side; kind: Kind; displayName: string; residenceCountry: string | null; nationalityCountry: string | null }[]
}

export type NewDealWords = {
  propertyTitle: string
  type: string
  types: { value: 'sale' | 'purchase'; label: string; hint: string }[]
  emirate: string
  emiratePlaceholder: string
  emirates: { value: string; label: string }[]
  community: string
  communityHint: string
  unit: string
  unitHint: string
  reference: string
  referenceHint: string
  tenure: string
  tenures: { value: Tenure; label: string }[]
  price: string
  priceHint: string
  optional: string
  paymentTitle: string
  methods: string
  methodsHint: string
  methodOptions: { value: Method; label: string }[]
  methodsNone: string
  reviewTitle: string
  reviewDescription: string
  reviewNoParties: string
  /** The review's button per step, a whole phrase in sentence case: "Change property". */
  change: Record<Exclude<WizardStep, 'review'>, string>
  stepNames: Record<WizardStep, string>
  progress: string
  position: string
  stepDone: string
  next: string
  back: string
  checking: string
  checkField: string
  /** A community or unit refused for an address or a refused word (server checkNewDealStep `refused`). */
  nameRefused: string
  partiesTitle: string
  partiesDescription: string
  addParty: string
  removeParty: string
  partyLegend: string[]
  side: string
  sides: { value: Side; label: string }[]
  partyKind: string
  kinds: { value: Kind; label: string }[]
  partyName: string
  partyNameHint: string
  submit: string
  submitting: string
  done: string
  required: { emirate: string; community: string; unit: string }
  invalidPrice: string
  /** Countries pass: the country fields of each party, and the picker's choices (core countryOptions). */
  country: { residence: string; residenceHint: string; nationality: string; nationalityHint: string; placeholder: string }
  countries: { value: string; label: string }[]
  errors: Record<string, string>
}

type PartyDraft = { key: number; side: Side; kind: Kind; displayName: string; residenceCountry: string; nationalityCountry: string }

const MAX_PARTIES = 8

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all))

/**
 * The new deal wizard (brief 6.7 and 7.6): property, payment, parties, then a
 * review. Each step is checked here for the plain mistakes, then on the server
 * (checkNewDealStep) before the next one opens. Everything typed stays put when
 * moving back and forth. Enter continues; the heading of each step takes focus
 * so a screen reader hears where it is.
 */
export function NewDealForm({ words, action, checkStep, dealHrefBase }: { words: NewDealWords; action: (input: NewDealInput) => Promise<ActionResult<{ dealId: string }>>; checkStep: StepCheck; dealHrefBase: string }) {
  const router = useRouter()
  const { toast } = useToast()
  const nextKey = useRef(1)
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)
  const [step, setStep] = useState(0)
  const [type, setType] = useState<'sale' | 'purchase'>('sale')
  const [emirate, setEmirate] = useState('')
  const [community, setCommunity] = useState('')
  const [unit, setUnit] = useState('')
  const [reference, setReference] = useState('')
  const [tenure, setTenure] = useState<Tenure>('unknown')
  const [price, setPrice] = useState('')
  const [methods, setMethods] = useState<Method[]>([])
  const [parties, setParties] = useState<PartyDraft[]>([{ key: 0, side: 'buyer', kind: 'individual', displayName: '', residenceCountry: '', nationalityCountry: '' }])
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const current: WizardStep = WIZARD_STEPS[step] ?? 'property'

  useEffect(() => {
    /* Not on first load: the page heading is where a reader starts. After a move, the step's own heading. */
    if (moved.current) heading.current?.focus({ preventScroll: false })
  }, [step])

  const clear = (name: string) =>
    setProblems((current) => {
      if (!(name in current)) return current
      const { [name]: _dropped, ...rest } = current
      return rest
    })

  const updateParty = (key: number, patch: Partial<PartyDraft>) => setParties((current) => current.map((party) => (party.key === key ? { ...party, ...patch } : party)))
  const amount = price.trim() === '' ? null : parseAmount(price)
  const namedParties = parties.filter((party) => party.displayName.trim() !== '')

  function draft(): NewDealInput {
    return {
      type,
      emirate,
      community: community.trim(),
      unit: unit.trim(),
      permitOrTitleReference: reference.trim() === '' ? null : reference.trim(),
      tenure,
      priceAed: amount,
      expectedPaymentMethods: methods,
      parties: namedParties.map(({ side, kind, displayName, residenceCountry, nationalityCountry }) => ({
        side,
        kind,
        displayName: displayName.trim(),
        residenceCountry: residenceCountry === '' ? null : residenceCountry,
        nationalityCountry: kind === 'individual' && nationalityCountry !== '' ? nationalityCountry : null,
      })),
    }
  }

  /** The plain mistakes, caught before asking the server. */
  function localProblems(at: WizardStep): Record<string, string> {
    const found: Record<string, string> = {}
    if (at === 'property' || at === 'review') {
      if (emirate === '') found['emirate'] = words.required.emirate
      if (community.trim() === '') found['community'] = words.required.community
      if (unit.trim() === '') found['unit'] = words.required.unit
    }
    if ((at === 'payment' || at === 'review') && price.trim() !== '' && amount === null) found['price'] = words.invalidPrice
    return found
  }

  /** The server names fields as the use-case does. Map them to this form's fields and words. */
  function serverProblems(fields: string[], refused: readonly string[] = []): Record<string, string> {
    const found: Record<string, string> = {}
    for (const field of fields) {
      if ((field === 'community' || field === 'unit') && refused.includes(field)) found[field] = words.nameRefused
      else if (field === 'emirate' || field === 'community' || field === 'unit') found[field] = words.required[field]
      else if (field === 'priceAed') found['price'] = words.invalidPrice
      else if (field === 'expectedPaymentMethods') found['methods'] = words.checkField
      else if (field === 'permitOrTitleReference') found['reference'] = words.checkField
      else if (field.startsWith('parties.')) {
        const named = namedParties[Number(field.slice('parties.'.length))]
        if (named !== undefined) found[`party-${named.key}`] = words.checkField
      } else found['form'] = words.checkField
    }
    return found
  }

  function stepOf(field: string): number {
    if (field === 'price' || field === 'methods') return WIZARD_STEPS.indexOf('payment')
    if (field.startsWith('party-')) return WIZARD_STEPS.indexOf('parties')
    if (field === 'form') return step
    return WIZARD_STEPS.indexOf('property')
  }

  function show(found: Record<string, string>) {
    setProblems(found)
    const first = Object.keys(found)[0]
    if (first === undefined) return
    const at = stepOf(first)
    if (at !== step) {
      moved.current = true
      setStep(at)
      return
    }
    document.querySelector<HTMLElement>(`[data-field="${first}"] input, [data-field="${first}"] button`)?.focus()
  }

  function go(to: number) {
    moved.current = true
    setFailure(null)
    setStep(to)
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setFailure(null)
    const local = localProblems(current)
    if (Object.keys(local).length > 0) return show(local)
    setPending(true)
    try {
      const checked = await checkStep(current, draft())
      if (!checked.ok) {
        setFailure(words.errors[checked.code] ?? words.errors['error'] ?? '')
        setPending(false)
        return
      }
      if (!checked.data.ok) {
        setPending(false)
        return show(serverProblems(checked.data.fields, checked.data.refused))
      }
      setProblems({})
      if (current !== 'review') {
        setPending(false)
        go(step + 1)
        return
      }
      const result = await action(draft())
      if (result.ok) {
        toast({ title: words.done })
        router.push(`${dealHrefBase}/${encodeURIComponent(result.data.dealId)}`)
      } else {
        setFailure(words.errors[result.code] ?? words.errors['error'] ?? '')
        setPending(false)
      }
    } catch {
      setFailure(words.errors['error'] ?? '')
      setPending(false)
    }
  }

  const labelOf = (options: { value: string; label: string }[], value: string) => options.find((option) => option.value === value)?.label ?? value
  const review: { step: Exclude<WizardStep, 'review'>; rows: { label: string; value: string }[] }[] = [
    {
      step: 'property',
      rows: [
        { label: words.type, value: labelOf(words.types, type) },
        { label: words.emirate, value: emirate },
        { label: words.community, value: community.trim() },
        { label: words.unit, value: unit.trim() },
        { label: words.reference, value: reference.trim() === '' ? '-' : reference.trim() },
        { label: words.tenure, value: labelOf(words.tenures, tenure) },
      ],
    },
    {
      step: 'payment',
      rows: [
        { label: words.price, value: amount === null ? '-' : price.trim() },
        { label: words.methods, value: methods.length === 0 ? words.methodsNone : methods.map((method) => labelOf(words.methodOptions, method)).join(', ') },
      ],
    },
    {
      step: 'parties',
      rows:
        namedParties.length === 0
          ? [{ label: words.partiesTitle, value: words.reviewNoParties }]
          : namedParties.map((party, index) => ({ label: words.partyLegend[index] ?? '', value: [party.displayName.trim(), labelOf(words.sides, party.side), labelOf(words.kinds, party.kind), ...(party.residenceCountry !== '' ? [`${words.country.residence}: ${labelOf(words.countries, party.residenceCountry)}`] : []), ...(party.kind === 'individual' && party.nationalityCountry !== '' ? [`${words.country.nationality}: ${labelOf(words.countries, party.nationalityCountry)}`] : [])].join(', ') })),
    },
  ]

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-reading flex-col gap-8" data-testid="new-deal-form" data-step={current}>
      <Stepper
        steps={WIZARD_STEPS.map((id) => ({ id, label: words.stepNames[id] }))}
        current={step}
        label={words.progress}
        positionLabel={fill(words.position, { n: step + 1, total: WIZARD_STEPS.length })}
        doneLabel={words.stepDone}
      />
      <h2 ref={heading} tabIndex={-1} className="text-card text-ink outline-none" data-testid="new-deal-step-title">
        {words.stepNames[current]}
      </h2>

      {current === 'property' ? (
        <fieldset className="flex min-w-0 flex-col gap-6">
          <legend className="sr-only">{words.propertyTitle}</legend>
          <Field label={words.type} group>
            <RadioGroup name="type" value={type} options={words.types} onValueChange={(value) => setType(value as 'sale' | 'purchase')} />
          </Field>
          <div data-field="emirate">
            <Field label={words.emirate} error={problems['emirate']} required>
              <Select
                name="emirate"
                value={emirate}
                options={words.emirates}
                placeholder={words.emiratePlaceholder}
                onValueChange={(value) => {
                  setEmirate(value)
                  clear('emirate')
                }}
              />
            </Field>
          </div>
          <div className="grid gap-6 sm:grid-cols-3">
            <div data-field="community" className="sm:col-span-2">
              <Field label={words.community} hint={words.communityHint} error={problems['community']} required>
                <Input name="community" value={community} maxLength={120} autoComplete="off" onChange={(change) => (setCommunity(change.target.value), clear('community'))} />
              </Field>
            </div>
            <div data-field="unit">
              <Field label={words.unit} hint={words.unitHint} error={problems['unit']} required>
                <Input name="unit" value={unit} maxLength={40} autoComplete="off" onChange={(change) => (setUnit(change.target.value), clear('unit'))} />
              </Field>
            </div>
          </div>
          <div data-field="reference">
            <Field label={words.reference} hint={words.referenceHint} optionalLabel={words.optional} error={problems['reference']}>
              <Input name="reference" value={reference} mono maxLength={80} autoComplete="off" onChange={(change) => (setReference(change.target.value), clear('reference'))} />
            </Field>
          </div>
          <Field label={words.tenure} group>
            <RadioGroup name="tenure" value={tenure} options={words.tenures} onValueChange={(value) => setTenure(value as Tenure)} />
          </Field>
        </fieldset>
      ) : null}

      {current === 'payment' ? (
        <fieldset className="flex min-w-0 flex-col gap-6">
          <legend className="sr-only">{words.paymentTitle}</legend>
          <div data-field="price">
            <Field label={words.price} hint={words.priceHint} optionalLabel={words.optional} error={problems['price']}>
              <Input name="price" value={price} mono inputMode="decimal" autoComplete="off" onChange={(change) => (setPrice(change.target.value), clear('price'))} />
            </Field>
          </div>
          <div data-field="methods" data-testid="expected-methods">
            <Field label={words.methods} hint={words.methodsHint} optionalLabel={words.optional} error={problems['methods']} group>
              <div className="flex flex-col gap-3">
                {words.methodOptions.map((option) => (
                  <Checkbox
                    key={option.value}
                    name={`method-${option.value}`}
                    label={option.label}
                    checked={methods.includes(option.value)}
                    onCheckedChange={(checked) => {
                      clear('methods')
                      setMethods((now) => (checked === true ? [...now.filter((item) => item !== option.value), option.value] : now.filter((item) => item !== option.value)))
                    }}
                  />
                ))}
              </div>
            </Field>
          </div>
        </fieldset>
      ) : null}

      {current === 'parties' ? (
        <fieldset className="flex min-w-0 flex-col gap-6">
          <legend className="sr-only">{words.partiesTitle}</legend>
          <p className="text-body text-ink-2">{words.partiesDescription}</p>
          <ol className="flex flex-col gap-6" data-testid="new-deal-parties">
            {parties.map((party, index) => (
              <li key={party.key} className="flex flex-col gap-4 rounded-evidence border border-line bg-canvas p-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-label text-ink">{words.partyLegend[index] ?? words.partyLegend.at(-1)}</span>
                  {parties.length > 1 ? (
                    <IconButton label={words.removeParty} onClick={() => setParties((current) => current.filter((item) => item.key !== party.key))}>
                      <Trash2 aria-hidden size={20} strokeWidth={1.75} />
                    </IconButton>
                  ) : null}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={words.side}>
                    <Select name={`side-${party.key}`} value={party.side} options={words.sides} onValueChange={(value) => updateParty(party.key, { side: value as Side })} />
                  </Field>
                  <Field label={words.partyKind}>
                    <Select name={`kind-${party.key}`} value={party.kind} options={words.kinds} onValueChange={(value) => updateParty(party.key, { kind: value as Kind })} />
                  </Field>
                </div>
                <div data-field={`party-${party.key}`}>
                  <Field label={words.partyName} hint={words.partyNameHint} optionalLabel={words.optional} error={problems[`party-${party.key}`]}>
                    <Input name={`name-${party.key}`} value={party.displayName} maxLength={200} autoComplete="off" onChange={(change) => (updateParty(party.key, { displayName: change.target.value }), clear(`party-${party.key}`))} />
                  </Field>
                </div>
                {/* Countries pass: residence for every kind, nationality for a person (brief 13). */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={words.country.residence} hint={words.country.residenceHint} optionalLabel={words.optional}>
                    <Select name={`residence-${party.key}`} value={party.residenceCountry} options={words.countries} placeholder={words.country.placeholder} onValueChange={(value) => updateParty(party.key, { residenceCountry: value })} />
                  </Field>
                  {party.kind === 'individual' ? (
                    <Field label={words.country.nationality} hint={words.country.nationalityHint} optionalLabel={words.optional}>
                      <Select name={`nationality-${party.key}`} value={party.nationalityCountry} options={words.countries} placeholder={words.country.placeholder} onValueChange={(value) => updateParty(party.key, { nationalityCountry: value })} />
                    </Field>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          {parties.length < MAX_PARTIES ? (
            <div>
              <Button
                type="button"
                variant="secondary"
                icon={<Plus aria-hidden size={20} strokeWidth={1.75} />}
                onClick={() => {
                  const key = nextKey.current
                  nextKey.current += 1
                  setParties((current) => [...current, { key, side: current.some((item) => item.side === 'seller') ? 'buyer' : 'seller', kind: 'individual', displayName: '', residenceCountry: '', nationalityCountry: '' }])
                }}
              >
                {words.addParty}
              </Button>
            </div>
          ) : null}
        </fieldset>
      ) : null}

      {current === 'review' ? (
        <div className="flex flex-col gap-6" data-testid="new-deal-review">
          <p className="text-body text-ink-2">{words.reviewDescription}</p>
          {review.map((section) => (
            <section key={section.step} className="flex flex-col gap-3 rounded-evidence border border-line bg-canvas p-4" data-testid={`review-${section.step}`}>
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-label text-ink">{words.stepNames[section.step]}</h3>
                <Button type="button" variant="quiet" size="md" onClick={() => go(WIZARD_STEPS.indexOf(section.step))}>
                  {words.change[section.step]}
                </Button>
              </div>
              <dl className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                {section.rows.map((row) => (
                  <div key={`${row.label}-${row.value}`} className="contents">
                    <dt className="text-label text-ink-2">{row.label}</dt>
                    <dd className="text-body text-ink break-words">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      ) : null}

      {failure !== null || problems['form'] !== undefined ? (
        <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700" data-testid="form-error">
          <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <p>{failure ?? problems['form']}</p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" loading={pending} loadingLabel={current === 'review' ? words.submitting : words.checking}>
          {current === 'review' ? words.submit : words.next}
        </Button>
        {step > 0 ? (
          <Button type="button" variant="quiet" size="lg" disabled={pending} icon={<ChevronLeft aria-hidden size={20} strokeWidth={1.75} />} onClick={() => go(step - 1)}>
            {words.back}
          </Button>
        ) : null}
      </div>
    </form>
  )
}
