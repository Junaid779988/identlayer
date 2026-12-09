'use client'

import type { BraContent, BraDimensionEntry, BraDimensionId, ControlStrength, RiskLevel } from '@identlayer/core/platform/programme-matrix'
import { braGaps, isOverride, outsideAppetite, suggestInherent, suggestOverall, suggestResidual } from '@identlayer/core/platform/programme-matrix'
import { Button, Field, RadioGroup, Textarea, cx, useToast } from '@identlayer/ui'
import { Check, CircleAlert, Lightbulb, SignalHigh, SignalLow, SignalMedium, TriangleAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import type { ActionResult } from '@/server/action-result'
import type { FormErrorWords } from '@/components/console/OfficerForm'

export interface BraBuilderWords {
  level: Record<RiskLevel, string>
  strength: Record<ControlStrength, string>
  levelTag: Record<RiskLevel, string>
  notRated: string
  suggestion: string
  ourMethod: string
  method: { title: string; methodology: string; methodologyHint: string; appetite: string; appetiteHint: string; national: string; nationalHint: string }
  factor: {
    likelihood: string
    impact: string
    inherent: string
    inherentHint: string
    evidence: string
    evidenceHint: string
    controls: string
    controlsHint: string
    strength: string
    residual: string
    residualHint: string
    suggested: Record<RiskLevel, string>
    suggestedNone: string
    rationale: string
    rationaleHint: string
    outside: string
    addEvidence: string
    added: string
  }
  overall: { title: string; rating: string; hint: string; rationale: string; rationaleHint: string }
  suggestTitle: string
  save: string
  saving: string
  saved: string
  unchanged: string
  /** "One thing left" and "{n} things left": the second holds a literal {n} filled in here. */
  gapsLeft: { one: string; other: string }
  noGaps: string
}

export interface BraFactor {
  id: BraDimensionId
  title: string
  question: string
  /** The rows behind it, rendered on the server. */
  sources: ReactNode
}

export interface BraSuggestionLine {
  dimension: BraDimensionId
  /** What the officer reads. */
  text: string
  /** Supporting lines: the share, the countries, the list date. */
  detail: string[]
  /** What "Add" puts into the evidence field. */
  evidence: string
}

export type SaveDraft = (input: { content: BraContent; basedOnRevisionId: string | null }) => Promise<ActionResult<{ revisionId: string; version: number; saved: boolean }>>

const LEVEL_ICON = { low: SignalLow, medium: SignalMedium, high: SignalHigh } as const
const LEVELS: readonly RiskLevel[] = ['low', 'medium', 'high']
const STRENGTHS: readonly ControlStrength[] = ['strong', 'adequate', 'weak']

function SuggestedLevel({ words, level, label }: { words: BraBuilderWords; level: RiskLevel | null; label: string }) {
  if (level === null) return <p className="text-caption font-normal text-ink-2">{words.factor.suggestedNone}</p>
  const Icon = LEVEL_ICON[level]
  return (
    <p className="flex items-center gap-1 text-caption text-ink-2" data-suggested={level}>
      <Icon aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />
      <span>{label}</span>
    </p>
  )
}

function Card({ id, title, description, children, aside }: { id: string; title: string; description?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} id={id} className="flex scroll-mt-24 flex-col gap-6 rounded-index border border-line bg-canvas p-7" data-factor={id}>
      <div className="flex flex-col gap-2">
        <h3 id={`${id}-title`} className="text-card text-ink">
          {title}
        </h3>
        {description !== undefined ? <p className="max-w-reading text-body text-ink-2">{description}</p> : null}
        {aside}
      </div>
      {children}
    </section>
  )
}

/**
 * The business risk assessment builder. It holds the whole draft in the
 * browser, shows the software's suggestions next to each rating as the
 * officer types, and saves the draft as one new revision. It sets nothing on
 * its own: every rating is the officer's choice.
 */
export function BraBuilder({
  initial,
  basedOnRevisionId,
  factors,
  suggestions,
  words,
  errors,
  methodSources,
  save,
}: {
  initial: BraContent
  basedOnRevisionId: string | null
  factors: readonly BraFactor[]
  suggestions: readonly BraSuggestionLine[]
  words: BraBuilderWords
  errors: FormErrorWords
  methodSources: { methodology: ReactNode; appetite: ReactNode; national: ReactNode; matrix: ReactNode; controls: ReactNode }
  save: SaveDraft
}) {
  const formId = useId()
  const router = useRouter()
  const { toast } = useToast()
  const [content, setContent] = useState<BraContent>(initial)
  const [basedOn, setBasedOn] = useState<string | null>(basedOnRevisionId)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<{ message: string; details: readonly string[] } | null>(null)

  const setTop = <K extends 'methodology' | 'appetite' | 'nationalAssessment' | 'overall' | 'overallRationale'>(key: K, value: BraContent[K]) => setContent((current) => ({ ...current, [key]: value }))
  const setEntry = (id: BraDimensionId, patch: Partial<BraDimensionEntry>) =>
    setContent((current) => ({ ...current, dimensions: { ...current.dimensions, [id]: { ...current.dimensions[id], ...patch } } }))

  const gaps = braGaps(content)
  const above = new Set(outsideAppetite(content))
  const overallSuggested = suggestOverall(content)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setFailure(null)
    try {
      const result = await save({ content, basedOnRevisionId: basedOn })
      if (result.ok) {
        setBasedOn(result.data.revisionId)
        toast({ title: result.data.saved ? words.saved : words.unchanged })
        router.refresh()
      } else {
        setFailure({ message: (errors as Record<string, string>)[result.code] ?? errors.error, details: result.code === 'blocked' ? result.details : [] })
      }
    } catch {
      setFailure({ message: errors.error, details: [] })
    } finally {
      setPending(false)
    }
  }

  const levelOptions = LEVELS.map((value) => ({ value, label: words.level[value] }))
  const strengthOptions = STRENGTHS.map((value) => ({ value, label: words.strength[value] }))

  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-6" data-testid="bra-builder">
      <Card id="bra-method" title={words.method.title}>
        <div className="flex max-w-reading flex-col gap-6">
          <Field label={words.method.methodology} hint={words.method.methodologyHint}>
            <Textarea name="methodology" rows={5} maxLength={6000} value={content.methodology} onChange={(change) => setTop('methodology', change.target.value)} />
          </Field>
          {methodSources.methodology}
          <Field label={words.method.appetite} hint={words.method.appetiteHint} group>
            <RadioGroup name="appetite" orientation="horizontal" value={content.appetite ?? ''} options={levelOptions} onValueChange={(next) => setTop('appetite', next as RiskLevel)} />
          </Field>
          {methodSources.appetite}
          <Field label={words.method.national} hint={words.method.nationalHint}>
            <Textarea name="nationalAssessment" rows={4} maxLength={4000} value={content.nationalAssessment} onChange={(change) => setTop('nationalAssessment', change.target.value)} />
          </Field>
          {methodSources.national}
        </div>
      </Card>

      {factors.map((factor) => {
        const entry = content.dimensions[factor.id]
        const inherent = suggestInherent(entry.likelihood, entry.impact)
        const residualSuggested = suggestResidual(inherent, entry.controlStrength)
        const override = isOverride(entry)
        const own = suggestions.filter((item) => item.dimension === factor.id)
        return (
          <Card key={factor.id} id={`factor-${factor.id}`} title={factor.title} description={factor.question} aside={factor.sources}>
            <div className="grid gap-6 md:grid-cols-2">
              <Field label={words.factor.likelihood} group>
                <RadioGroup name={`${factor.id}-likelihood`} orientation="horizontal" value={entry.likelihood ?? ''} options={levelOptions} onValueChange={(next) => setEntry(factor.id, { likelihood: next as RiskLevel })} />
              </Field>
              <Field label={words.factor.impact} group>
                <RadioGroup name={`${factor.id}-impact`} orientation="horizontal" value={entry.impact ?? ''} options={levelOptions} onValueChange={(next) => setEntry(factor.id, { impact: next as RiskLevel })} />
              </Field>
            </div>
            <div className="flex flex-col gap-1 rounded-evidence bg-mist p-4" data-testid={`inherent-${factor.id}`}>
              <p className="text-label text-ink">{words.factor.inherent}</p>
              <SuggestedLevel words={words} level={inherent} label={inherent === null ? '' : words.levelTag[inherent]} />
              <p className="text-caption font-normal text-ink-2">
                {words.factor.inherentHint} {words.ourMethod}.
              </p>
            </div>

            {own.length > 0 ? (
              <div className="flex flex-col gap-3 rounded-evidence border border-dashed border-line p-4" data-testid={`suggestions-${factor.id}`}>
                <p className="flex items-center gap-2 text-label text-ink">
                  <Lightbulb aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-2" />
                  {words.suggestTitle}
                  <span className="rounded-full bg-mist px-2 text-caption text-ink-2">{words.suggestion}</span>
                </p>
                <ul className="flex flex-col gap-4">
                  {own.map((item) => {
                    const added = entry.evidence.includes(item.evidence)
                    return (
                      <li key={item.text} className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between md:gap-6">
                        <div className="flex min-w-0 flex-col gap-1">
                          <p className="text-body text-ink">{item.text}</p>
                          {item.detail.map((line) => (
                            <p key={line} className="text-caption font-normal text-ink-2">
                              {line}
                            </p>
                          ))}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={added}
                          onClick={() => setEntry(factor.id, { evidence: entry.evidence.trim() === '' ? item.evidence : `${entry.evidence.trimEnd()}\n${item.evidence}` })}
                        >
                          {added ? <Check aria-hidden size={16} strokeWidth={1.75} /> : null}
                          {added ? words.factor.added : words.factor.addEvidence}
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : null}

            <div className="flex max-w-reading flex-col gap-6">
              <Field label={words.factor.evidence} hint={words.factor.evidenceHint}>
                <Textarea name={`${factor.id}-evidence`} rows={3} maxLength={4000} value={entry.evidence} onChange={(change) => setEntry(factor.id, { evidence: change.target.value })} />
              </Field>
              <Field label={words.factor.controls} hint={words.factor.controlsHint}>
                <Textarea name={`${factor.id}-controls`} rows={3} maxLength={4000} value={entry.controls} onChange={(change) => setEntry(factor.id, { controls: change.target.value })} />
              </Field>
              <Field label={words.factor.strength} group>
                <RadioGroup name={`${factor.id}-strength`} orientation="horizontal" value={entry.controlStrength ?? ''} options={strengthOptions} onValueChange={(next) => setEntry(factor.id, { controlStrength: next as ControlStrength })} />
              </Field>
              <Field label={words.factor.residual} hint={words.factor.residualHint} group>
                <RadioGroup name={`${factor.id}-residual`} orientation="horizontal" value={entry.residual ?? ''} options={levelOptions} onValueChange={(next) => setEntry(factor.id, { residual: next as RiskLevel })} />
              </Field>
              <SuggestedLevel words={words} level={residualSuggested} label={residualSuggested === null ? '' : words.factor.suggested[residualSuggested]} />
              {override ? (
                <Field label={words.factor.rationale} hint={words.factor.rationaleHint}>
                  <Textarea name={`${factor.id}-rationale`} rows={3} maxLength={2000} value={entry.rationale} onChange={(change) => setEntry(factor.id, { rationale: change.target.value })} />
                </Field>
              ) : null}
              {above.has(factor.id) ? (
                <p className="flex items-start gap-2 rounded-evidence bg-hold-50 p-4 text-label text-hold-700" data-testid={`outside-${factor.id}`}>
                  <TriangleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                  <span>{words.factor.outside}</span>
                </p>
              ) : null}
            </div>
          </Card>
        )
      })}

      <Card id="bra-overall" title={words.overall.title}>
        <div className="flex max-w-reading flex-col gap-6">
          <Field label={words.overall.rating} hint={words.overall.hint} group>
            <RadioGroup name="overall" orientation="horizontal" value={content.overall ?? ''} options={levelOptions} onValueChange={(next) => setTop('overall', next as RiskLevel)} />
          </Field>
          <SuggestedLevel words={words} level={overallSuggested} label={overallSuggested === null ? '' : words.factor.suggested[overallSuggested]} />
          {content.overall !== null && overallSuggested !== null && content.overall !== overallSuggested ? (
            <Field label={words.overall.rationale} hint={words.overall.rationaleHint}>
              <Textarea name="overallRationale" rows={3} maxLength={2000} value={content.overallRationale} onChange={(change) => setTop('overallRationale', change.target.value)} />
            </Field>
          ) : null}
          {methodSources.matrix}
        </div>
      </Card>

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

      {/* Stays in reach at the foot of the screen while the officer works down a long form. */}
      <div className="sticky bottom-4 z-10 flex flex-col gap-3 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-center md:justify-between md:gap-6">
        <p className={cx('flex items-center gap-2 text-label', gaps.length === 0 ? 'text-cleared-700' : 'text-ink-2')} data-testid="bra-gaps" data-gaps={gaps.length}>
          {gaps.length === 0 ? <Check aria-hidden size={20} strokeWidth={1.75} className="shrink-0" /> : null}
          {gaps.length === 0 ? words.noGaps : gaps.length === 1 ? words.gapsLeft.one : words.gapsLeft.other.replace('{n}', String(gaps.length))}
        </p>
        <Button type="submit" form={formId} loading={pending} loadingLabel={words.saving}>
          {words.save}
        </Button>
      </div>
    </form>
  )
}
