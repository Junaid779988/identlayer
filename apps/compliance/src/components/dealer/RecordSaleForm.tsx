'use client'

import { Button, Checkbox, Field, Input, RadioGroup, Select, useToast } from '@identlayer/ui'
import { CircleAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { refusedNameFields } from '@/config/name-refusals'
import type { ActionResult } from '@/server/action-result'
import { parseAmount } from '@/components/workspace/amount'

type Kind = 'individual' | 'company' | 'legal_arrangement'

export interface RecordSaleInput {
  customerId: string | null
  newCustomer: { kind: Kind; displayName: string; residenceCountry: string | null; nationalityCountry: string | null } | null
  goods: string
  reference: string | null
  amountAed: number
  method: string
  paidOn: string | null
  thirdPartyPayer: boolean
}

export interface RecordSaleWords {
  customerTitle: string
  who: string
  whoNew: string
  whoReturning: string
  customer: string
  customerPlaceholder: string
  customerRequired: string
  kind: string
  kinds: { value: Kind; label: string }[]
  name: string
  nameHint: string
  nameRequired: string
  country: string
  countryHint: string
  countryInvalid: string
  countryPlaceholder: string
  nationality: string
  nationalityHint: string
  /** The picker's choices (core countryOptions; countries pass). */
  countries: { value: string; label: string }[]
  saleTitle: string
  goods: string
  goodsHint: string
  goodsRequired: string
  reference: string
  optional: string
  amount: string
  amountHint: string
  amountRequired: string
  amountInvalid: string
  method: string
  methods: { value: string; label: string }[]
  paidOn: string
  thirdParty: string
  submit: string
  submitting: string
  done: string
  errors: Record<string, string>
}

/**
 * "Record sale": the customer (new or from an earlier sale), what was sold and
 * the first payment. The answer is the same whatever the sale means for
 * compliance, and the form goes to the sale's page when it is recorded.
 */
export function RecordSaleForm({ words, customers, action, today }: { words: RecordSaleWords; customers: { value: string; label: string }[]; action: (input: RecordSaleInput) => Promise<ActionResult<{ saleId: string }>>; today: string }) {
  const router = useRouter()
  const { toast } = useToast()
  const [who, setWho] = useState<'new' | 'returning'>('new')
  const [customerId, setCustomerId] = useState('')
  const [kind, setKind] = useState<Kind>('individual')
  const [name, setName] = useState('')
  const [country, setCountry] = useState('')
  const [nationality, setNationality] = useState('')
  const [goods, setGoods] = useState('')
  const [reference, setReference] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [paidOn, setPaidOn] = useState('')
  const [thirdParty, setThirdParty] = useState(false)
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const found: Record<string, string> = {}
    if (who === 'returning' && customerId === '') found['customer'] = words.customerRequired
    if (who === 'new' && name.trim() === '') found['name'] = words.nameRequired
    if (who === 'new' && country !== '' && !words.countries.some((option) => option.value === country)) found['country'] = words.countryInvalid
    if (goods.trim() === '') found['goods'] = words.goodsRequired
    const parsed = parseAmount(amount)
    if (amount.trim() === '') found['amount'] = words.amountRequired
    else if (parsed === null) found['amount'] = words.amountInvalid
    setProblems(found)
    setFailure(null)
    if (Object.keys(found).length > 0 || parsed === null) return
    setPending(true)
    try {
      const result = await action({
        customerId: who === 'returning' ? customerId : null,
        newCustomer: who === 'new' ? { kind, displayName: name.trim(), residenceCountry: country === '' ? null : country, nationalityCountry: kind === 'individual' && nationality !== '' ? nationality : null } : null,
        goods: goods.trim(),
        reference: reference.trim() === '' ? null : reference.trim(),
        amountAed: parsed,
        method,
        paidOn: paidOn === '' ? null : paidOn,
        thirdPartyPayer: thirdParty,
      })
      if (result.ok) {
        toast({ title: words.done })
        router.push(`/dealer/sales/${encodeURIComponent(result.data.saleId)}`)
        return
      }
      /*
       * A goods description refused by the name check (it is kept as the sale's community): say so, under the field
       * too (words pass), in words for a description, not a name (round 14: it said "This name cannot be saved").
       */
      const refusedGoods = words.errors['goods_refused']
      if (result.code === 'invalid_input' && refusedGoods !== undefined && refusedNameFields(result.details).includes('goods')) {
        setProblems({ goods: refusedGoods })
        setFailure(refusedGoods)
      } else setFailure(words.errors[result.code] ?? words.errors['error'] ?? '')
    } catch {
      setFailure(words.errors['error'] ?? '')
    }
    setPending(false)
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-reading flex-col gap-16" data-testid="record-sale">
      <fieldset className="flex flex-col gap-6">
        <legend className="mb-6 text-card text-ink">{words.customerTitle}</legend>
        {customers.length > 0 ? (
          <Field label={words.who} group>
            <RadioGroup name="who" value={who} options={[{ value: 'new', label: words.whoNew }, { value: 'returning', label: words.whoReturning }]} onValueChange={(next) => setWho(next as 'new' | 'returning')} />
          </Field>
        ) : null}
        {who === 'returning' ? (
          <Field label={words.customer} error={problems['customer']} required>
            <Select name="customerId" value={customerId} options={customers} placeholder={words.customerPlaceholder} onValueChange={setCustomerId} />
          </Field>
        ) : (
          <>
            <Field label={words.kind} group>
              <RadioGroup name="kind" value={kind} options={words.kinds} onValueChange={(next) => setKind(next as Kind)} />
            </Field>
            <Field label={words.name} hint={words.nameHint} error={problems['name']} required>
              <Input name="displayName" value={name} maxLength={200} autoComplete="off" onChange={(change) => setName(change.target.value)} />
            </Field>
            <Field label={words.country} hint={words.countryHint} optionalLabel={words.optional} error={problems['country']}>
              <Select name="residenceCountry" value={country} options={words.countries} placeholder={words.countryPlaceholder} onValueChange={setCountry} />
            </Field>
            {kind === 'individual' ? (
              <Field label={words.nationality} hint={words.nationalityHint} optionalLabel={words.optional}>
                <Select name="nationalityCountry" value={nationality} options={words.countries} placeholder={words.countryPlaceholder} onValueChange={setNationality} />
              </Field>
            ) : null}
          </>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-6">
        <legend className="mb-6 text-card text-ink">{words.saleTitle}</legend>
        <Field label={words.goods} hint={words.goodsHint} error={problems['goods']} required>
          <Input name="goods" value={goods} maxLength={120} autoComplete="off" onChange={(change) => setGoods(change.target.value)} />
        </Field>
        <Field label={words.reference} optionalLabel={words.optional}>
          <Input name="reference" value={reference} maxLength={40} mono autoComplete="off" onChange={(change) => setReference(change.target.value)} />
        </Field>
        <Field label={words.amount} hint={words.amountHint} error={problems['amount']} required>
          <Input name="amountAed" value={amount} maxLength={24} mono inputMode="decimal" autoComplete="off" onChange={(change) => setAmount(change.target.value)} />
        </Field>
        <Field label={words.method} group>
          <RadioGroup name="method" value={method} options={words.methods} onValueChange={setMethod} />
        </Field>
        <Field label={words.paidOn} optionalLabel={words.optional}>
          <Input name="paidOn" type="date" value={paidOn} max={today} onChange={(change) => setPaidOn(change.target.value)} />
        </Field>
        <Checkbox label={words.thirdParty} checked={thirdParty} onCheckedChange={(checked) => setThirdParty(checked === true)} />
      </fieldset>

      {failure !== null ? (
        <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700" data-testid="form-error">
          <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <p>{failure}</p>
        </div>
      ) : null}
      <div>
        <Button type="submit" loading={pending} loadingLabel={words.submitting}>
          {words.submit}
        </Button>
      </div>
    </form>
  )
}
