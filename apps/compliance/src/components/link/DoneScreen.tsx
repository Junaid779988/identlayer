'use client'

import { CompletionCheck } from '@identlayer/ui'
import type { LinkFlowView, LinkStatusView } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { ScreenTitle } from './parts'
import { StatusPanel } from './StatusPanel'

/**
 * After sending. It says what was sent and what happens next, and promises
 * nothing about how the checks or the sale will go. The check mark drawing
 * is the flow's one moment of motion (brief 6.8).
 */
export function DoneScreen({ view, status, copy }: { view: LinkFlowView; status: LinkStatusView | null; copy: LinkCopy }) {
  const t = copy.done
  const organisation = view.organisation.name
  const hasOwners = (view.owners?.entities.some((entity) => entity.owners.some((owner) => owner.kind === 'individual')) ?? false) === true
  const next = [t.nextReview, t.nextMore, t.nextOutcome]
  return (
    <div className="flex flex-col gap-8" data-testid="link-done">
      <div className="flex flex-col items-center gap-4 pt-8 text-center">
        <CompletionCheck label={t.check} />
        <ScreenTitle>{t.title}</ScreenTitle>
        <p className="text-body text-ink-2">{fill(t.body, { organisation })}</p>
      </div>
      <section aria-labelledby="what-next" className="flex flex-col gap-4 rounded-index border border-line p-7">
        <h2 id="what-next" className="text-card text-ink">
          {t.nextTitle}
        </h2>
        <ol className="flex flex-col gap-3">
          {next.map((line, index) => (
            <li key={line} className="flex items-start gap-3">
              <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-mist text-caption text-ink-2 tabular-nums">
                {index + 1}
              </span>
              <p className="text-body text-ink">{fill(line, { organisation })}</p>
            </li>
          ))}
        </ol>
        {hasOwners ? <p className="text-label font-normal text-ink-2">{view.party.kind === 'legal_arrangement' ? t.ownersNoteTrust : t.ownersNote}</p> : null}
      </section>
      {status !== null ? (
        <section aria-label={copy.status.title} className="flex flex-col gap-4">
          <StatusPanel status={status} copy={copy} />
        </section>
      ) : null}
      <p className="mx-auto text-center text-label font-normal text-ink-2">{t.close}</p>
    </div>
  )
}
