import { Check, Circle, Loader } from 'lucide-react'
import type { LinkStatusView } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { ICON_SIZE } from '@identlayer/ui'

const PROGRESS_ICON = { waiting: Circle, started: Loader, sent: Check } as const

/**
 * The buyer's own progress after sending (brief 7.3, 7.6): the steps they
 * sent and how far each owner has got with their own link. Drawn in ink on
 * mist, never in a status colour: "Sent" is about the person's own step, not
 * an outcome, and must not read like one. The view holds nothing else
 * (core linkStatus.ts, checked by linkStatusForHolder).
 */
export function StatusPanel({ status, copy }: { status: LinkStatusView; copy: LinkCopy }) {
  const t = copy.status
  return (
    <div className="flex flex-col gap-6" data-testid="link-status">
      <section aria-labelledby="status-steps" className="flex flex-col gap-4 rounded-index border border-line p-7">
        <h2 id="status-steps" className="text-card text-ink">
          {t.stepsTitle}
        </h2>
        <ul className="flex flex-col gap-3" data-testid="status-steps">
          {status.stepsSent.map((step) => (
            <li key={step} className="flex items-center justify-between gap-4" data-step={step}>
              <span className="text-body text-ink">{copy.stepNames[step]}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-mist px-2 py-1 text-caption text-ink-2">
                <Check aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                {t.stepSent}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {status.owners.length > 0 ? (
        <section aria-labelledby="status-owners" className="flex flex-col gap-4 rounded-index border border-line p-7" data-testid="status-owners">
          <div className="flex flex-col gap-2">
            <h2 id="status-owners" className="text-card text-ink">
              {t.ownersTitle}
            </h2>
            <p className="text-label font-normal text-ink-2">{t.ownersBody}</p>
          </div>
          <p className="text-body text-ink" data-testid="owners-to-finish" data-count={status.ownersToFinish}>
            {status.ownersToFinish === 0 ? t.ownersAllSent : status.ownersToFinish === 1 ? t.ownersToFinishOne : fill(t.ownersToFinishMany, { n: status.ownersToFinish })}
          </p>
          <ul className="flex flex-col">
            {status.owners.map((owner) => {
              const Icon = PROGRESS_ICON[owner.progress]
              return (
                <li key={owner.key} className="flex items-start justify-between gap-4 border-t border-line py-3 last:border-b" data-progress={owner.progress}>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-body break-words text-ink">{owner.displayName}</span>
                    {owner.forEntity !== null ? <span className="text-caption font-normal text-ink-2">{fill(t.forEntity, { entity: owner.forEntity })}</span> : null}
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-mist px-2 py-1 text-caption text-ink-2">
                    <Icon aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                    {t.progress[owner.progress]}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      <p className="text-label font-normal text-ink-2">{fill(t.noOutcome, { organisation: status.organisation })}</p>
    </div>
  )
}
