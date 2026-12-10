import { ICON_SIZE, DeadlineChip, MATCH_STATES, MatchState, ProgressRing, RiskMeter, STATUSES, StatusPill, type RiskLevel } from '@identlayer/ui'
import { LevelIcon } from '@/components/shell/LevelIcon'
import { checklist, riskReasons } from './data'
import { fill, type Messages } from './messages'
import { Grid, Mono, Section, Specimen, Sub } from './parts'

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
            <DeadlineChip businessDaysRemaining={2} label={d.two} />
            <DeadlineChip businessDaysRemaining={1} label={d.one} />
            <DeadlineChip businessDaysRemaining={0} label={d.today} />
            <DeadlineChip businessDaysRemaining={-2} label={d.overdue} />
          </div>
        </Sub>
      </Grid>

      <Sub title={s.matchState.title} note={s.matchState.note}>
        <div className="flex flex-wrap gap-3" data-testid="match-states">
          {MATCH_STATES.map((state) => (
            <MatchState key={state} state={state} label={s.matchState[state]} />
          ))}
        </div>
      </Sub>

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

      <Sub title={s.meterStates.title} note={s.meterStates.note}>
        <Grid className="gap-y-8">
          <Specimen label={s.meterStates.none} className="lg:col-span-4">
            <RiskMeter level="low" labels={s.risk} summary={s.riskSummary.low} reasonsLabel={s.why} reasons={[]} className="self-stretch" />
          </Specimen>
          <Specimen label={s.meterStates.many} className="lg:col-span-4">
            <RiskMeter
              className="self-stretch"
              level="high"
              labels={s.risk}
              summary={s.riskSummary.high}
              reasonsLabel={s.why}
              reasons={s.meterStates.manyReasons.map((text, index) => ({ id: `many-${index}`, text, href: '#evidence-match', evidence: 'payment' }))}
            />
          </Specimen>
          <Specimen label={s.meterStates.factor} className="lg:col-span-4">
            <RiskMeter
              className="self-stretch"
              level="medium"
              labels={s.risk}
              summary={s.riskSummary.medium}
              reasonsLabel={s.why}
              reasons={s.meterStates.factorReasons.map((text, index) =>
                index === 0
                  ? { id: `factor-${index}`, text, href: '#status', evidence: 'factor', note: s.meterStates.toFactor }
                  : { id: `factor-${index}`, text, href: '#evidence-upload', evidence: 'payment' },
              )}
            />
          </Specimen>
        </Grid>
      </Sub>

      <Sub title={s.level.title} note={s.level.note}>
        <div className="flex flex-wrap items-center gap-x-12 gap-y-6" data-testid="level-icons">
          {LEVELS.map((level) => (
            <Specimen key={level} label={<Mono>{s.level.sizes}</Mono>}>
              <span className="flex items-center gap-3 text-label text-ink">
                <LevelIcon level={level} size={ICON_SIZE.inline} className="shrink-0" />
                <LevelIcon level={level} size={20} className="shrink-0" />
                {s.risk[level]}
              </span>
            </Specimen>
          ))}
        </div>
      </Sub>

      <Sub title={s.ring} note={s.ringNote}>
        <div className="flex flex-wrap items-center gap-x-12 gap-y-6">
          <div className="flex flex-wrap items-end gap-6">
            {[0, 1, 2, 3, 4].map((done) => (
              <Specimen key={done} label={<Mono>{`${done} / 4`}</Mono>}>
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
