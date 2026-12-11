'use client'

import { ICON_SIZE, Button, IndexCard, StatusPill, type Status } from '@identlayer/ui'
import { Circle, Clock } from 'lucide-react'
import type { LinkFlowView } from '@/server/usecases'
import { fill, type LinkCopy, type LinkSector } from './copy'
import { welcomeTimeKey } from './link-minutes'
import { ScreenTitle } from './parts'

type StepId = LinkFlowView['steps'][number]

/* A step not yet started is not a status: no spinner, no tint, just an empty circle and the words. */
function stepState(view: LinkFlowView, step: StepId, t: LinkCopy['welcome']['state']): { status: Status | 'open'; label: string } {
  if (step === 'identity') {
    if (view.identity.state === 'retry') return { status: 'hold', label: t.tryAgain }
    if (view.identity.state === 'pending') return { status: 'progress', label: t.checking }
    if (view.identity.state === 'failed') return { status: 'hold', label: t.notConfirmed }
  }
  return view.stepsDone.includes(step) ? { status: 'cleared', label: t.done } : { status: 'open', label: t.open }
}

/**
 * The first screen, and the one a person comes back to: who is asking, why,
 * how long it takes, and where they stand. One button, to the first open step.
 */
export function WelcomeScreen({ view, copy, sector, expires, onContinue }: { view: LinkFlowView; copy: LinkCopy; sector: LinkSector; expires: string; onContinue: () => void }) {
  const t = copy.welcome
  const organisation = view.organisation.name
  const started = view.stepsDone.length > 0
  const left = view.steps.filter((step) => step !== 'review' && !view.stepsDone.includes(step)).length
  const leftLabel = left === 0 ? t.leftNone : left === 1 ? t.leftOne : fill(t.leftMany, { n: left })
  /* Each line's minutes are held to the timed model by ./link-minutes.ts and welcome-minutes.test.tsx. */
  const time = t[welcomeTimeKey(view.role, view.party.kind)]
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <ScreenTitle>{fill(t.title, { name: view.party.displayName })}</ScreenTitle>
        <p className="text-body text-ink">{fill(view.role === 'owner' ? (view.namedInTrust ? t.askedByTrustParty : t.askedByOwner) : t.askedBy, { organisation })}</p>
        <p className="text-body text-ink-2">{fill(t.why, { organisation })}</p>
        <p className="flex items-start gap-2 text-label font-normal text-ink-2">
          <Clock aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <span>{time}</span>
        </p>
      </div>
      <IndexCard tab={t.stepsTitle} sector={sector.colour} className="flex flex-col gap-4">
        <p className="text-label text-ink" data-testid="steps-left">
          {leftLabel}
        </p>
        <ol className="flex flex-col gap-3">
          {view.steps.map((step) => {
            const state = stepState(view, step, t.state)
            const trust = view.party.kind === 'legal_arrangement'
            const label =
              step === 'identity' && view.party.kind !== 'individual'
                ? trust
                  ? t.steps.identityTrust
                  : t.steps.identityCompany
                : step === 'owners' && trust
                  ? t.steps.ownersTrust
                  : t.steps[step]
            return (
              <li key={step} className="flex items-center justify-between gap-3" data-step={step}>
                <span className="min-w-0 text-body">{label}</span>
                {state.status === 'open' ? (
                  <span className="inline-flex h-6 shrink-0 items-center gap-1 px-2 text-caption text-ink-2" data-status="open">
                    <Circle aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
                    <span>{state.label}</span>
                  </span>
                ) : (
                  <StatusPill status={state.status} label={state.label} size="sm" className="shrink-0" />
                )}
              </li>
            )
          })}
        </ol>
      </IndexCard>
      <div className="flex flex-col gap-3">
        <Button variant="brand" size="lg" fullWidth onClick={onContinue}>
          {started ? t.continue : t.start}
        </Button>
        <p className="mx-auto text-center text-caption font-normal text-ink-2">{fill(t.expires, { date: expires })}</p>
      </div>
    </div>
  )
}
