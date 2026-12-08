import { DeadlineChip, ProgressRing, RiskMeter, STATUSES, StatusPill, type RiskLevel } from '@identlayer/ui'
import { checklist, riskReasons } from './data'
import { fill, type Messages } from './messages'
import { Grid, Section, Specimen, Sub } from './parts'

const LEVELS: readonly RiskLevel[] = ['low', 'medium', 'high']
const METER_SPAN: Record<RiskLevel, string> = { low: 'lg:col-span-4', medium: 'lg:col-span-4', high: 'lg:col-span-4' }

export function StatusSection({ t }: { t: Messages }) {
  const s = t.status
  const d = s.deadline
  return (
    <Section id="status" title={s.title} intro={s.intro}>
      <Grid className="gap-y-12">
        <Sub title={s.pills} className="lg:col-span-5">
          <div className="flex flex-wrap gap-3">
            {STATUSES.map((status) => (
              <StatusPill key={status} status={status} label={t.statusName[status]} />
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            {STATUSES.map((status) => (
              <StatusPill key={status} status={status} label={t.statusName[status]} size="sm" />
            ))}
          </div>
        </Sub>
        <Sub title={s.chips} note={s.chipsNote} className="lg:col-span-7">
          <div className="flex flex-wrap gap-3">
            <DeadlineChip businessDaysRemaining={5} label={d.five} />
            <DeadlineChip businessDaysRemaining={3} label={d.three} />
            <DeadlineChip businessDaysRemaining={2} label={d.two} />
            <DeadlineChip businessDaysRemaining={1} label={d.one} />
            <DeadlineChip businessDaysRemaining={0} label={d.today} />
            <DeadlineChip businessDaysRemaining={-2} label={d.overdue} />
          </div>
        </Sub>
      </Grid>

      <Sub title={s.meter} note={s.meterNote}>
        <Grid className="gap-y-8">
          {LEVELS.map((level) => (
            <RiskMeter
              key={level}
              level={level}
              labels={s.risk}
              summary={s.riskSummary[level]}
              reasonsLabel={s.why}
              reasons={riskReasons(t, level)}
              className={METER_SPAN[level]}
            />
          ))}
        </Grid>
      </Sub>

      <Sub title={s.ring} note={s.ringNote}>
        <div className="flex flex-wrap items-center gap-x-12 gap-y-6">
          <div className="flex flex-wrap items-end gap-6">
            {[0, 1, 2, 3, 4].map((done) => (
              <Specimen key={done} label={`${done} / 4`}>
                <ProgressRing parts={checklist(t, done)} summary={fill(s.ringSummary, { done })} />
              </Specimen>
            ))}
          </div>
          <ProgressRing parts={checklist(t, 2)} summary={fill(s.ringSummary, { done: 2 })} size={64} showList />
        </div>
      </Sub>
    </Section>
  )
}
