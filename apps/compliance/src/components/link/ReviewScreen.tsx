'use client'

import { Button, EvidenceCard } from '@identlayer/ui'
import { CircleCheck, CirclePause, Loader } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatNumber } from '@/i18n/format'
import type { LinkFlowView } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { documentsLabel, sourceTypeLabel } from './FundsScreen'
import { Problem, ScreenTitle } from './parts'

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-[2px] shrink-0">{icon}</span>
      <div className="min-w-0 flex-1 text-label text-ink">{children}</div>
    </div>
  )
}

const done = <CircleCheck aria-hidden size={20} strokeWidth={1.75} className="text-cleared-700" />

/** Everything the person gave, read back to them, and the one button that sends it. */
export function ReviewScreen({
  view,
  copy,
  busy,
  error,
  onEdit,
  onSend,
}: {
  view: LinkFlowView
  copy: LinkCopy
  busy: boolean
  error: string | null
  onEdit: (screen: 'owners' | 'funds') => void
  onSend: () => void
}) {
  const t = copy.review
  const organisation = view.organisation.name
  const identity = view.identity.state
  const ownerCount = view.owners?.entities.reduce((sum, entity) => sum + entity.owners.length, 0) ?? 0
  const sources = view.funds?.sources ?? []
  /* A trust lists the people behind it, not owners (trusts pass). */
  const trust = view.party.kind === 'legal_arrangement'
  const grouped = view.owners?.entities.some((entity) => entity.isCustomer && entity.beneficiaryClass !== null) ?? false
  const people = (n: number) => (grouped ? fill(t.peopleGroup, { n: formatNumber(n) }) : n === 1 ? t.peopleOne : fill(t.peopleMany, { n: formatNumber(n) }))
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <ScreenTitle>{t.title}</ScreenTitle>
        <p className="text-body text-ink-2">{t.intro}</p>
      </div>
      <div className="flex flex-col gap-6" data-testid="review-summary">
        <EvidenceCard>
          <Line icon={done}>{t.consent}</Line>
        </EvidenceCard>
        <EvidenceCard>
          {identity === 'passed' ? (
            <Line icon={done}>{t.identityPassed}</Line>
          ) : identity === 'failed' ? (
            <Line icon={<CirclePause aria-hidden size={20} strokeWidth={1.75} className="text-hold-700" />}>{fill(t.identityFailed, { organisation })}</Line>
          ) : (
            <Line icon={<Loader aria-hidden size={20} strokeWidth={1.75} className="text-cobalt-700" />}>{t.identityPending}</Line>
          )}
        </EvidenceCard>
        {view.owners !== null ? (
          <EvidenceCard className="flex flex-col gap-3">
            <Line icon={done}>
              <span className="block">{trust ? t.ownersTrust : t.owners}</span>
              <span className="block font-normal text-ink-2">{trust ? people(ownerCount) : ownerCount === 1 ? t.ownersOne : fill(t.ownersMany, { n: formatNumber(ownerCount) })}</span>
            </Line>
            <Button variant="quiet" size="md" className="self-start" onClick={() => onEdit('owners')}>
              {t.change}
            </Button>
          </EvidenceCard>
        ) : null}
        {view.funds !== null ? (
          <EvidenceCard className="flex flex-col gap-3">
            <Line icon={done}>
              <span className="block">{t.funds}</span>
              <ul className="mt-1 flex flex-col gap-1 font-normal text-ink-2">
                {sources.map((source) => (
                  <li key={source.id} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      {sourceTypeLabel(copy, source.sourceType)}, {documentsLabel(copy, source.documents).toLowerCase()}
                    </span>
                    {source.amountAed !== null ? <span className="shrink-0 font-mono tabular-nums">{fill(copy.funds.amount, { amount: formatNumber(source.amountAed) })}</span> : null}
                  </li>
                ))}
              </ul>
            </Line>
            <Button variant="quiet" size="md" className="self-start" onClick={() => onEdit('funds')}>
              {t.change}
            </Button>
          </EvidenceCard>
        ) : null}
      </div>
      {error !== null ? <Problem>{error}</Problem> : null}
      <div className="flex flex-col gap-3">
        <Button variant="brand" size="lg" fullWidth loading={busy} loadingLabel={t.sending} onClick={onSend}>
          {fill(t.send, { organisation })}
        </Button>
        <p className="mx-auto text-center text-caption font-normal text-ink-2">{t.after}</p>
      </div>
    </div>
  )
}
