import { FileSpine, ICON_SIZE, IndexCard, StatusPill, type FileSpineEntry } from '@identlayer/ui'
import { FileText, FileUp, Gavel, IdCard, ScanSearch, Share2 } from 'lucide-react'
import { HASHES } from './data'
import type { Messages } from './messages'
import { Grid, Mono, Specimen, Sub } from './parts'

const icon = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const
const DAY = '2026-12-08'

/*
 * Brief 6.7: "an evidence card for every event (check, match decision, upload,
 * decision, report, share)". One entry of each kind, newest at the top. The
 * hashes are the demo's own (data.ts), each 64 hex characters.
 */
function entries(t: Messages): FileSpineEntry[] {
  const k = t.record.kinds
  const a = t.record.actor
  return [
    { id: 'kind-share', at: `${DAY}T11:20:00+04:00`, timeLabel: '11:20', actor: a.officer, summary: k.share, hash: HASHES.share, icon: <Share2 {...icon} /> },
    { id: 'kind-report', at: `${DAY}T11:05:00+04:00`, timeLabel: '11:05', actor: a.system, summary: k.report, hash: HASHES.report, icon: <FileText {...icon} /> },
    { id: 'kind-decision', at: `${DAY}T10:47:00+04:00`, timeLabel: '10:47', actor: a.officer, summary: k.decision, hash: HASHES.decision, icon: <Gavel {...icon} /> },
    { id: 'kind-match', at: `${DAY}T10:44:00+04:00`, timeLabel: '10:44', actor: a.officer, summary: k.matchDecision, hash: HASHES.matchDecision, icon: <ScanSearch {...icon} /> },
    { id: 'kind-upload', at: `${DAY}T10:36:00+04:00`, timeLabel: '10:36', actor: 'Demo Holdings Ltd', summary: k.upload, hash: HASHES.upload, icon: <FileUp {...icon} /> },
    { id: 'kind-check', at: `${DAY}T10:31:00+04:00`, timeLabel: '10:31', actor: a.system, summary: k.check, hash: HASHES.identity, icon: <IdCard {...icon} /> },
  ]
}

/**
 * The record's other states: the spine with every kind of entry, and one deal
 * as the officer and the agent read it (brief 7.2: "The agent's version shows
 * 'With compliance' in place of any report information"). The agent's card
 * carries no report marker and no hint of one, as on the agent's deal page
 * (`app/app/deals/[id]/page.tsx`); the officer's marker looks like the
 * console's (`DecisionScreen`, payment report marker).
 *
 * The spine and the two readers show one deal at one moment (cleanup pass):
 * the buyer is cleared (the spine's decision is on the buyer, which is what a
 * buyer file needs, `issueBuyerFile` in `server/usecases/buyerFiles.ts`), the
 * REAR draft is prepared, and the deal itself has no decision yet. So the
 * officer reads it in progress and the agent reads "With compliance", as
 * `dealStatusForAgent` gives for any deal not cleared or declined. Before,
 * the spine said "Decision: cleared" while the officer's card was on hold.
 */
export function RecordKinds({ t }: { t: Messages }) {
  const r = t.record
  const v = r.views
  const payments = (marker: boolean) => (
    <dl className="flex w-full flex-col gap-2 text-label font-normal">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <dt className="text-ink-2">{r.payments.transfer}</dt>
        <dd>
          <Mono>AED 3,390,000</Mono>
        </dd>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <dt className="text-ink-2">{r.payments.cash}</dt>
        <dd className="flex flex-wrap items-center gap-3">
          <Mono>AED 60,000</Mono>
          {marker ? (
            <span className="inline-flex h-6 items-center gap-1 rounded-full bg-hold-50 ps-2 pe-3 text-caption whitespace-nowrap text-hold-700" data-testid="design-report-marker">
              <FileText aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
              <span aria-hidden>{v.reportMarker}</span>
              <span className="sr-only">{v.reportMarkerName}</span>
            </span>
          ) : null}
        </dd>
      </div>
    </dl>
  )
  return (
    <Grid className="gap-y-12">
      <Sub title={r.kinds.heading} note={r.kinds.note} className="lg:col-span-5">
        <div data-testid="spine-kinds">
          <FileSpine entries={entries(t)} label={r.kinds.heading} expandHashLabel={r.expandHash} collapseHashLabel={r.collapseHash} />
        </div>
      </Sub>
      <Sub title={v.heading} note={v.note} className="lg:col-span-7">
        <div className="flex flex-col gap-6">
          <Specimen label={v.officer} className="items-stretch" data-testid="view-officer">
            <IndexCard tab={t.cards.tab.payments} sector="lagoon">
              <div className="flex flex-col items-start gap-4">
                <StatusPill status="progress" label={t.statusName.progress} />
                {payments(true)}
              </div>
            </IndexCard>
          </Specimen>
          <Specimen label={v.agent} className="items-stretch" data-testid="view-agent">
            <IndexCard tab={t.cards.tab.payments} sector="lagoon">
              <div className="flex flex-col items-start gap-4">
                <StatusPill status="progress" label={v.withCompliance} />
                {payments(false)}
              </div>
            </IndexCard>
          </Specimen>
        </div>
      </Sub>
    </Grid>
  )
}
