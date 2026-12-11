'use client'

import {
  Button,
  FileSpine,
  IndexCard,
  ProgressRing,
  RiskMeter,
  StatusPill,
  useToast,
  type FileSpineEntry,
} from '@identlayer/ui'
import { FileUp, Gavel, IdCard, ListChecks, ScanSearch, Send } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { HASHES, checklist, riskReasons } from './data'
import { fill, messages as t } from './messages'
import { Grid, Mono, Section, Specimen, Sub } from './parts'

const icon = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const
const DAY = '2026-12-08'

/** `children`: the record's static states (RecordKinds), shown under the live demo in the same section. */
export function RecordDemo({ children }: { children?: ReactNode }) {
  const r = t.record
  const { toast } = useToast()
  const [phase, setPhase] = useState<'open' | 'recording' | 'recorded'>('open')
  const timer = useRef<number | undefined>(undefined)

  const base: FileSpineEntry[] = [
    { id: 'match', at: `${DAY}T10:42:00+04:00`, timeLabel: '10:42', actor: r.actor.system, summary: r.entry.match, hash: HASHES.match, icon: <ScanSearch {...icon} /> },
    { id: 'screening', at: `${DAY}T10:40:00+04:00`, timeLabel: '10:40', actor: r.actor.system, summary: r.entry.screening, hash: HASHES.screening, icon: <ListChecks {...icon} /> },
    { id: 'upload', at: `${DAY}T10:36:00+04:00`, timeLabel: '10:36', actor: 'Demo Holdings Ltd', summary: r.entry.upload, hash: HASHES.upload, icon: <FileUp {...icon} /> },
    { id: 'identity', at: `${DAY}T10:31:00+04:00`, timeLabel: '10:31', actor: r.actor.system, summary: r.entry.identity, hash: HASHES.identity, icon: <IdCard {...icon} /> },
    { id: 'link', at: `${DAY}T09:58:00+04:00`, timeLabel: '09:58', actor: r.actor.agent, summary: r.entry.link, hash: HASHES.link, icon: <Send {...icon} /> },
  ]
  const decision: FileSpineEntry = {
    id: 'decision',
    at: `${DAY}T10:47:00+04:00`,
    timeLabel: '10:47',
    actor: r.actor.officer,
    summary: r.entry.decision,
    hash: HASHES.decision,
    icon: <Gavel {...icon} />,
  }
  const recorded = phase === 'recorded'
  const entries = recorded ? [decision, ...base] : base

  const record = () => {
    setPhase('recording')
    timer.current = window.setTimeout(() => {
      setPhase('recorded')
      toast({ title: t.action.decisionRecorded, description: r.toastDescription })
    }, 500)
  }
  const reset = () => {
    window.clearTimeout(timer.current)
    setPhase('open')
  }

  return (
    <Section id="record" title={r.title} intro={r.intro}>
      <Grid className="gap-y-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="text-card text-ink">{r.dealTitle}</h3>
              <p className="text-label font-normal text-ink-2">
                {r.sale}
                {t.meta.listSep}
                <Mono>AED 3,450,000</Mono>
                {t.meta.listSep}
                {r.agent}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <Button onClick={record} loading={phase === 'recording'} loadingLabel={t.action.recordingDecision} disabled={recorded}>
                {t.action.recordDecision}
              </Button>
              <Button variant="quiet" onClick={reset} disabled={phase === 'open'}>
                {t.action.reset}
              </Button>
            </div>
          </div>
          <IndexCard tab={t.cards.tab.buyer} sector="lagoon">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h4 className="text-card">{t.cards.buyer.name}</h4>
              <StatusPill status={recorded ? 'cleared' : 'hold'} label={recorded ? t.statusName.cleared : t.statusName.hold} />
            </div>
            <div className="mt-6 grid grid-cols-1 gap-8 sm:grid-cols-2">
              <ProgressRing
                parts={checklist(t, recorded ? 4 : 3)}
                summary={fill(t.status.ringSummary, { done: recorded ? 4 : 3 })}
                size={64}
                showList
              />
              <RiskMeter
                level="medium"
                labels={t.status.risk}
                summary={t.status.riskSummary.medium}
                reasonsLabel={t.status.why}
                reasons={riskReasons(t, 'medium')}
              />
            </div>
          </IndexCard>
          <Specimen label={r.emptyHeading}>
            <FileSpine entries={[]} label={r.spine} expandHashLabel={r.expandHash} collapseHashLabel={r.collapseHash} empty={r.empty} />
          </Specimen>
        </div>
        <Sub title={r.spine} className="lg:col-span-5">
          <FileSpine entries={entries} label={r.spine} expandHashLabel={r.expandHash} collapseHashLabel={r.collapseHash} />
        </Sub>
      </Grid>
      {children}
    </Section>
  )
}
