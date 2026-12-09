'use client'

import { Button, Field, Input, RadioGroup, Select, IconButton, useToast } from '@identlayer/ui'
import { CircleAlert, Plus, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'
import type { ActionResult } from '@/server/action-result'
import { parseAmount } from './amount'

type Side = 'buyer' | 'seller'
type Kind = 'individual' | 'company' | 'legal_arrangement'
type Tenure = 'freehold' | 'leasehold' | 'unknown'

export type NewDealInput = {
  type: 'sale' | 'purchase'
  emirate: string
  community: string
  unit: string
  permitOrTitleReference: string | null
  tenure: Tenure
  priceAed: number | null
  parties: { side: Side; kind: Kind; displayName: string }[]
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
  errors: Record<string, string>
}

type PartyDraft = { key: number; side: Side; kind: Kind; displayName: string }

const MAX_PARTIES = 8

/**
 * The new-deal form. Fast and forgiving: only the address is required, the
 * price takes commas, and a party row left empty is simply skipped.
 */
export function NewDealForm({ words, action, dealHrefBase }: { words: NewDealWords; action: (input: NewDealInput) => Promise<ActionResult<{ dealId: string }>>; dealHrefBase: string }) {
  const router = useRouter()
  const { toast } = useToast()
  const nextKey = useRef(1)
  const [type, setType] = useState<'sale' | 'purchase'>('sale')
  const [emirate, setEmirate] = useState('')
  const [community, setCommunity] = useState('')
  const [unit, setUnit] = useState('')
  const [reference, setReference] = useState('')
  const [tenure, setTenure] = useState<Tenure>('freehold')
  const [price, setPrice] = useState('')
  const [parties, setParties] = useState<PartyDraft[]>([{ key: 0, side: 'buyer', kind: 'individual', displayName: '' }])
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const clear = (name: string) =>
    setProblems((current) => {
      if (!(name in current)) return current
      const { [name]: _dropped, ...rest } = current
      return rest
    })

  const updateParty = (key: number, patch: Partial<PartyDraft>) => setParties((current) => current.map((party) => (party.key === key ? { ...party, ...patch } : party)))

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const found: Record<string, string> = {}
    if (emirate === '') found['emirate'] = words.required.emirate
    if (community.trim() === '') found['community'] = words.required.community
    if (unit.trim() === '') found['unit'] = words.required.unit
    const amount = price.trim() === '' ? null : parseAmount(price)
    if (price.trim() !== '' && amount === null) found['price'] = words.invalidPrice
    setProblems(found)
    setFailure(null)
    if (Object.keys(found).length > 0) {
      const first = Object.keys(found)[0]
      document.querySelector<HTMLElement>(`[data-field="${first}"] input, [data-field="${first}"] button`)?.focus()
      return
    }
    setPending(true)
    try {
      const result = await action({
        type,
        emirate,
        community: community.trim(),
        unit: unit.trim(),
        permitOrTitleReference: reference.trim() === '' ? null : reference.trim(),
        tenure,
        priceAed: amount,
        parties: parties.filter((party) => party.displayName.trim() !== '').map(({ side, kind, displayName }) => ({ side, kind, displayName: displayName.trim() })),
      })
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

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-reading flex-col gap-12" data-testid="new-deal-form">
      <fieldset className="flex min-w-0 flex-col gap-6">
        <legend className="mb-6 text-card text-ink">{words.propertyTitle}</legend>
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
        <Field label={words.reference} hint={words.referenceHint} optionalLabel={words.optional}>
          <Input name="reference" value={reference} mono maxLength={80} autoComplete="off" onChange={(change) => setReference(change.target.value)} />
        </Field>
        <Field label={words.tenure} group>
          <RadioGroup name="tenure" value={tenure} options={words.tenures} onValueChange={(value) => setTenure(value as Tenure)} />
        </Field>
        <div data-field="price">
          <Field label={words.price} hint={words.priceHint} optionalLabel={words.optional} error={problems['price']}>
            <Input name="price" value={price} mono inputMode="decimal" autoComplete="off" onChange={(change) => (setPrice(change.target.value), clear('price'))} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="flex min-w-0 flex-col gap-6">
        <legend className="mb-2 text-card text-ink">{words.partiesTitle}</legend>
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
              <Field label={words.partyName} hint={words.partyNameHint} optionalLabel={words.optional}>
                <Input name={`name-${party.key}`} value={party.displayName} maxLength={200} autoComplete="off" onChange={(change) => updateParty(party.key, { displayName: change.target.value })} />
              </Field>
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
                setParties((current) => [...current, { key, side: current.some((item) => item.side === 'seller') ? 'buyer' : 'seller', kind: 'individual', displayName: '' }])
              }}
            >
              {words.addParty}
            </Button>
          </div>
        ) : null}
      </fieldset>

      {failure !== null ? (
        <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700" data-testid="form-error">
          <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <p>{failure}</p>
        </div>
      ) : null}
      <div>
        <Button type="submit" size="lg" loading={pending} loadingLabel={words.submitting}>
          {words.submit}
        </Button>
      </div>
    </form>
  )
}
