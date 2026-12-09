'use client'

import { Button, IndexCard, StatusPill, type Status } from '@identlayer/ui'
import { Clock } from 'lucide-react'
import type { LinkFlowView } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { ScreenTitle } from './parts'

type StepId = LinkFlowView['steps'][number]

function stepState(view: LinkFlowView, step: StepId, t: LinkCopy['welcome']['state']): { status: Status; label: string } {
  if (step === 'identity') {
    if (view.identity.state === 'retry') return { status: 'hold', label: t.tryAgain }
    if (view.identity.state === 'pending') return { status: 'progress', label: t.checking }
    if (view.identity.state === 'failed') return { status: 'hold', label: t.notConfirmed }
  }
  return view.stepsDone.includes(step) ? { status: 'cleared', label: t.done } : { status: 'progress', label: t.open }
}

/**
 * The first screen, and the one a person comes back to: who is asking, why,
 * how long it takes, and where they stand. One button, to the first open step.
 */
export function WelcomeScreen({ view, copy, expires, onContinue }: { view: LinkFlowView; copy: LinkCopy; expires: string; onContinue: () => void }) {
  const t = copy.welcome
  const organisation = view.organisation.name
  const started = view.stepsDone.length > 0
  const left = view.steps.filter((step) => step !== 'review' && !view.stepsDone.includes(step)).length
  const leftLabel = left === 0 ? t.leftNone : left === 1 ? t.leftOne : fill(t.leftMany, { n: left })
  const time = view.role === 'owner' ? t.timeOwner : view.party.kind === 'individual' ? t.time : t.timeCompany
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <ScreenTitle>{fill(t.title, { name: view.party.displayName })}</ScreenTitle>
        <p className="text-body text-ink">{fill(view.role === 'owner' ? t.askedByOwner : t.askedBy, { organisation })}</p>
        <p className="text-body text-ink-2">{t.why}</p>
        <p className="flex items-start gap-2 text-label font-normal text-ink-2">
          <Clock aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <span>{time}</span>
        </p>
      </div>
      <IndexCard tab={t.stepsTitle} sector="lagoon" className="flex flex-col gap-4">
        <p className="text-label text-ink" data-testid="steps-left">
          {leftLabel}
        </p>
        <ol className="flex flex-col gap-3">
          {view.steps.map((step) => {
            const state = stepState(view, step, t.state)
            const label = step === 'identity' && view.party.kind !== 'individual' ? t.steps.identityCompany : t.steps[step]
            return (
              <li key={step} className="flex items-center justify-between gap-3" data-step={step}>
                <span className="min-w-0 text-body">{label}</span>
                <StatusPill status={state.status} label={state.label} size="sm" className="shrink-0" />
              </li>
            )
          })}
        </ol>
      </IndexCard>
      <div className="flex flex-col gap-3">
        <Button variant="brand" size="lg" fullWidth onClick={onContinue}>
          {started ? t.continue : t.start}
        </Button>
        <p className="text-center text-caption font-normal text-ink-2">{fill(t.expires, { date: expires })}</p>
      </div>
    </div>
  )
}
