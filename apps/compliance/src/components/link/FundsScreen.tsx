'use client'

import { Button, RowCard } from '@identlayer/ui'
import { Plus } from 'lucide-react'
import { formatNumber } from '@/i18n/format'
import type { LinkFlowView } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { Reason, ScreenTitle } from './parts'

export function sourceTypeLabel(copy: LinkCopy, sourceType: string): string {
  const types: Record<string, string> = copy.funds.types
  return types[sourceType] ?? copy.funds.types.other
}

export function documentsLabel(copy: LinkCopy, count: number): string {
  return count === 0 ? copy.funds.documentsNone : count === 1 ? copy.funds.documentsOne : fill(copy.funds.documentsMany, { n: formatNumber(count) })
}

/** The sources declared so far. Empty, it invites the first one. With one or more, it offers the next step. */
export function FundsScreen({ view, copy, onAdd, onContinue }: { view: LinkFlowView; copy: LinkCopy; onAdd: () => void; onContinue: () => void }) {
  const t = copy.funds
  const sources = view.funds?.sources ?? []
  const total = sources.reduce((sum, source) => sum + (source.amountAed ?? 0), 0)
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <ScreenTitle>{t.title}</ScreenTitle>
        <p className="text-body text-ink">{view.role === 'seller' ? t.introSeller : t.intro}</p>
      </div>
      {sources.length === 0 ? (
        <>
          <Reason>{fill(t.why, { organisation: view.organisation.name })}</Reason>
          <p className="text-body text-ink-2">{t.empty}</p>
          <Button variant="brand" size="lg" fullWidth icon={<Plus aria-hidden size={20} strokeWidth={1.75} />} onClick={onAdd}>
            {t.add}
          </Button>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <ul className="flex flex-col gap-6">
              {sources.map((source) => (
                <li key={source.id} data-testid="funds-row">
                  <RowCard status="cleared">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 text-label text-ink">{sourceTypeLabel(copy, source.sourceType)}</span>
                      {source.amountAed !== null ? <span className="shrink-0 font-mono text-label text-ink tabular-nums">{fill(t.amount, { amount: formatNumber(source.amountAed) })}</span> : null}
                    </div>
                    <p className="mt-1 line-clamp-2 text-label font-normal text-ink-2">{source.description}</p>
                    <p className="mt-1 text-caption font-normal text-ink-2">{documentsLabel(copy, source.documents)}</p>
                  </RowCard>
                </li>
              ))}
            </ul>
            {sources.length > 1 ? (
              <div className="flex items-baseline justify-between gap-3 px-4">
                <span className="text-label text-ink-2">{t.total}</span>
                <span className="font-mono text-label text-ink tabular-nums">{fill(t.amount, { amount: formatNumber(total) })}</span>
              </div>
            ) : null}
          </div>
          <div className="flex flex-col gap-3">
            <Button variant="brand" size="lg" fullWidth onClick={onContinue}>
              {t.continue}
            </Button>
            <Button variant="secondary" size="lg" fullWidth icon={<Plus aria-hidden size={20} strokeWidth={1.75} />} onClick={onAdd}>
              {t.addAnother}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
