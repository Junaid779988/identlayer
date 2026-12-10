'use client'

import { Button, Checkbox, DecisionCard, Field, Input, RadioGroup, useToast } from '@identlayer/ui'
import { CircleAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent } from 'react'
import type { ActionResult } from '@/server/action-result'

export interface ExportFormWords {
  title: string
  body: string
  from: string
  fromHint: string
  fromRequired: string
  to: string
  toHint: string
  toRequired: string
  scope: string
  scopeAll: string
  scopeAllHint: string
  scopeSelected: string
  scopeSelectedHint: string
  deals: string
  dealsHint: string
  parties: string
  partiesHint: string
  noChoices: string
  chooseOne: string
  submit: string
  submitting: string
  done: string
  errors: Record<'invalid_input' | 'not_permitted' | 'not_found' | 'blocked' | 'conflict' | 'not_configured' | 'error', string>
}

export interface ExportFormInput {
  from: string
  to: string
  scope: 'all' | 'selected'
  dealIds: string[]
  partyIds: string[]
}

type Choice = { value: string; label: string }

/**
 * "Export inspection pack". The officer picks the period and what it covers;
 * on success the preview of the new pack opens. Words come as props: a
 * client component gets no console wording of its own.
 */
export function ExportForm({
  id,
  words,
  action,
  base = '/console',
  today,
  defaultFrom,
  deals,
  parties,
}: {
  /** For the pack history's empty state to jump to (`EmptyStateJump`). */
  id?: string
  words: ExportFormWords
  action: (input: ExportFormInput) => Promise<ActionResult<{ packId: string }>>
  /** '/console' or '/desk/console': where the new pack's preview opens. */
  base?: string
  today: string
  defaultFrom: string
  deals: readonly Choice[]
  parties: readonly Choice[]
}) {
  const formId = useId()
  const router = useRouter()
  const { toast } = useToast()
  const [from, setFrom] = useState(defaultFrom)
  const [to, setTo] = useState(today)
  const [scope, setScope] = useState<'all' | 'selected'>('all')
  const [dealIds, setDealIds] = useState<string[]>([])
  const [partyIds, setPartyIds] = useState<string[]>([])
  const [problems, setProblems] = useState<Partial<Record<'from' | 'to' | 'scope', string>>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const toggle = (list: string[], set: (next: string[]) => void, value: string, on: boolean) => set(on ? [...list, value] : list.filter((item) => item !== value))

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const found: typeof problems = {}
    if (from.trim() === '') found.from = words.fromRequired
    if (to.trim() === '') found.to = words.toRequired
    if (scope === 'selected' && dealIds.length + partyIds.length === 0) found.scope = words.chooseOne
    setProblems(found)
    setFailure(null)
    if (Object.keys(found).length > 0) return
    setPending(true)
    try {
      const result = await action({ from, to, scope, dealIds: scope === 'selected' ? dealIds : [], partyIds: scope === 'selected' ? partyIds : [] })
      if (result.ok) {
        toast({ title: words.done })
        router.push(`${base}/inspection/${encodeURIComponent(result.data.packId)}`)
        return
      }
      setFailure(words.errors[result.code as keyof ExportFormWords['errors']] ?? words.errors.error)
    } catch {
      setFailure(words.errors.error)
    }
    setPending(false)
  }

  return (
    <DecisionCard
      title={words.title}
      description={words.body}
      id={id}
      data-testid="inspection-export"
      primaryAction={
        <Button type="submit" form={formId} loading={pending} loadingLabel={words.submitting}>
          {words.submit}
        </Button>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="flex max-w-reading flex-col gap-6">
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label={words.from} hint={words.fromHint} error={problems.from} required>
            <Input name="from" type="date" value={from} max={to || today} onChange={(change) => setFrom(change.target.value)} />
          </Field>
          <Field label={words.to} hint={words.toHint} error={problems.to} required>
            <Input name="to" type="date" value={to} min={from || undefined} max={today} onChange={(change) => setTo(change.target.value)} />
          </Field>
        </div>
        <Field label={words.scope} error={problems.scope} group required>
          <RadioGroup
            name="scope"
            value={scope}
            onValueChange={(next) => setScope(next === 'selected' ? 'selected' : 'all')}
            options={[
              { value: 'all', label: words.scopeAll, hint: words.scopeAllHint },
              { value: 'selected', label: words.scopeSelected, hint: words.scopeSelectedHint },
            ]}
          />
        </Field>
        {scope === 'selected' ? (
          deals.length === 0 ? (
            <p className="text-body text-ink-2">{words.noChoices}</p>
          ) : (
            <div className="grid gap-6 md:grid-cols-2" data-testid="inspection-choices">
              <Field label={words.deals} hint={words.dealsHint} group>
                <div className="flex max-h-80 flex-col gap-3 overflow-y-auto rounded-evidence border border-line bg-canvas p-4">
                  {deals.map((deal) => (
                    <Checkbox key={deal.value} label={deal.label} checked={dealIds.includes(deal.value)} onCheckedChange={(checked) => toggle(dealIds, setDealIds, deal.value, checked === true)} />
                  ))}
                </div>
              </Field>
              <Field label={words.parties} hint={words.partiesHint} group>
                <div className="flex max-h-80 flex-col gap-3 overflow-y-auto rounded-evidence border border-line bg-canvas p-4">
                  {parties.map((party) => (
                    <Checkbox key={party.value} label={party.label} checked={partyIds.includes(party.value)} onCheckedChange={(checked) => toggle(partyIds, setPartyIds, party.value, checked === true)} />
                  ))}
                </div>
              </Field>
            </div>
          )
        ) : null}
        {failure !== null ? (
          <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700" data-testid="form-error">
            <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
            <p>{failure}</p>
          </div>
        ) : null}
      </form>
    </DecisionCard>
  )
}
