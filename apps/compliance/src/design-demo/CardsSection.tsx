import {
  Button,
  DecisionCard,
  EvidenceCard,
  FloatingLayer,
  Hash,
  IndexCard,
  IndexTab,
  ProgressRing,
  RiskMeter,
  StatusPill,
  SummaryCard,
} from '@identlayer/ui'
import { HASHES, QUEUE, checklist, riskReasons } from './data'
import type { Messages } from './messages'
import { Grid, Mono, Section, Specimen, Sub } from './parts'

const TAB_SECTORS = ['lagoon', 'saffron', 'iris', 'rose', 'cobalt'] as const
import { QueueRow } from './QueueRow'

export function CardsSection({ t }: { t: Messages }) {
  const c = t.cards
  return (
    <Section id="cards" title={c.title} intro={c.intro}>
      <Sub title={c.index.heading} note={c.index.note}>
        <Grid>
          <IndexCard tab={c.tab.buyer} sector="lagoon" interactive wrapperClassName="lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h4 className="text-card">{c.buyer.name}</h4>
              <StatusPill status="hold" label={t.statusName.hold} />
            </div>
            <div className="mt-6 grid grid-cols-1 gap-8 sm:grid-cols-2">
              <div className="flex flex-col gap-4">
                <ProgressRing parts={checklist(t, 3)} summary={c.buyer.ringSummary} size={64} showList />
                <div className="flex flex-col text-label font-normal text-ink-2">
                  <span>{c.buyer.owners}</span>
                  <span>{c.buyer.funds}</span>
                </div>
              </div>
              <RiskMeter
                level="medium"
                labels={t.status.risk}
                summary={t.status.riskSummary.medium}
                reasonsLabel={t.status.why}
                reasons={riskReasons(t, 'medium')}
              />
            </div>
          </IndexCard>
          <div className="flex flex-col gap-6 lg:col-span-5">
            <IndexCard tab={c.tab.seller} sector="lagoon" interactive>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h4 className="text-card">{c.seller.name}</h4>
                  <span className="text-label font-normal text-ink-2">{c.seller.note}</span>
                </div>
                <StatusPill status="cleared" label={t.statusName.cleared} />
              </div>
            </IndexCard>
            <IndexCard tab={c.tab.payments} sector="lagoon" selected>
              <dl className="flex flex-col gap-2 text-label font-normal">
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-ink-2">{t.record.payments.transfer}</dt>
                  <dd>
                    <Mono>AED 3,390,000</Mono>
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-ink-2">{t.record.payments.cash}</dt>
                  <dd>
                    <Mono>AED 60,000</Mono>
                  </dd>
                </div>
              </dl>
            </IndexCard>
            <p className="text-caption font-normal text-ink-2">{c.selectedNote}</p>
          </div>
        </Grid>
        <p className="text-label font-normal text-ink-2">{c.sectorNote}</p>
        <Grid>
          <IndexCard tab={t.sector.lagoon} sector="lagoon" wrapperClassName="lg:col-span-4">
            <h4 className="text-card">{c.project.creek.name}</h4>
            <p className="mt-1 text-label font-normal text-ink-2">{c.project.creek.note}</p>
          </IndexCard>
          <IndexCard tab={t.sector.saffron} sector="saffron" wrapperClassName="lg:col-span-5">
            <h4 className="text-card">{c.client.saffron}</h4>
            <p className="mt-1 text-label font-normal text-ink-2">{c.comingNext}</p>
          </IndexCard>
          <IndexCard tab={t.sector.iris} sector="iris" wrapperClassName="lg:col-span-3">
            <h4 className="text-card">{c.client.iris}</h4>
            <p className="mt-1 text-label font-normal text-ink-2">{c.comingNext}</p>
          </IndexCard>
          <IndexCard tab={t.sector.rose} sector="rose" wrapperClassName="lg:col-span-5">
            <h4 className="text-card">{c.client.rose}</h4>
            <p className="mt-1 text-label font-normal text-ink-2">{c.comingNext}</p>
          </IndexCard>
          <IndexCard tab={c.tab.reportDraft} sector="cobalt" wrapperClassName="lg:col-span-7">
            <h4 className="text-card">{c.report.name}</h4>
            <p className="mt-1 text-label font-normal text-ink-2">{c.report.note}</p>
          </IndexCard>
        </Grid>
      </Sub>

      <Sub title={c.states.heading} note={c.states.note}>
        {/* The hover specimen is frozen: a card that is not interactive, drawn with the border hover gives (`hoverEdge` in packages/ui cards.tsx, hover:border-ink-3). Important, so it wins over the card's own border-line whatever order the CSS is in. */}
        <Grid data-testid="card-states">
          <Specimen label={c.states.rest} className="items-stretch lg:col-span-4" data-testid="card-state-rest">
            <IndexCard tab={c.tab.seller} sector="lagoon">
              <h4 className="text-card">{c.seller.name}</h4>
              <p className="mt-1 text-label font-normal text-ink-2">{c.seller.note}</p>
            </IndexCard>
          </Specimen>
          <Specimen label={c.states.hover} className="items-stretch lg:col-span-4" data-testid="card-state-hover">
            <IndexCard tab={c.tab.seller} sector="lagoon" className="border-ink-3!" data-hover-specimen="">
              <h4 className="text-card">{c.seller.name}</h4>
              <p className="mt-1 text-label font-normal text-ink-2">{c.seller.note}</p>
            </IndexCard>
          </Specimen>
          <Specimen label={c.states.selected} className="items-stretch lg:col-span-4" data-testid="card-state-selected">
            <IndexCard tab={c.tab.seller} sector="lagoon" selected>
              <h4 className="text-card">{c.seller.name}</h4>
              <p className="mt-1 text-label font-normal text-ink-2">{c.seller.note}</p>
            </IndexCard>
          </Specimen>
        </Grid>
      </Sub>

      <Sub title={c.tabs.heading} note={c.tabs.note}>
        <div className="flex flex-wrap items-end gap-3" data-testid="index-tabs">
          {TAB_SECTORS.map((sector) => (
            <IndexTab key={sector} sector={sector}>
              {t.sector[sector]}
            </IndexTab>
          ))}
        </div>
      </Sub>

      <Sub title={c.summary.heading} note={c.summary.note}>
        <Grid>
          <SummaryCard tone="hold" label={c.summary.due.label} className="lg:col-span-6">
            <ul className="flex flex-col gap-1 text-card">
              {c.summary.due.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </SummaryCard>
          <SummaryCard tone="cleared" label={c.summary.cleared.label} figure="18" className="lg:col-span-3" />
          <SummaryCard tone="cobalt" label={c.summary.reports.label} figure="3" className="lg:col-span-3" />
          <SummaryCard
            tone="lagoon"
            label={c.summary.files.label}
            figure="19"
            note={c.summary.files.note}
            className="lg:col-span-5"
          />
          <SummaryCard
            tone="declined"
            label={c.summary.declined.label}
            figure="1"
            note={c.summary.declined.note}
            className="lg:col-span-7"
          />
        </Grid>
      </Sub>

      <Sub title={c.developer.heading} note={c.developer.note}>
        <Grid data-testid="developer-row">
          <IndexCard tab={t.sector.lagoon} sector="lagoon" wrapperClassName="lg:col-span-4">
            <h4 className="text-card">{c.project.creek.name}</h4>
            <p className="mt-1 text-label font-normal text-ink-2">{c.project.creek.note}</p>
          </IndexCard>
          <IndexCard tab={t.sector.lagoon} sector="lagoon" wrapperClassName="lg:col-span-4">
            <h4 className="text-card">{c.project.marina.name}</h4>
            <p className="mt-1 text-label font-normal text-ink-2">{c.project.marina.note}</p>
          </IndexCard>
          <SummaryCard tone="cleared" label={c.summary.brokers.label} figure={c.developer.brokersFigure} note={c.summary.brokers.note} className="lg:col-span-4" />
        </Grid>
      </Sub>

      <Grid className="gap-y-12">
        <Sub title={c.decision.heading} note={c.decision.note} className="lg:col-span-7">
          <DecisionCard
            title={c.decision.title}
            description={c.decision.description}
            primaryAction={<Button>{t.action.recordDecision}</Button>}
            secondaryAction={<Button variant="secondary">{t.action.askForDocuments}</Button>}
          />
        </Sub>
        <Sub title={c.floating.heading} note={c.floating.note} className="lg:col-span-5">
          <FloatingLayer>
            <h4 className="text-card">{c.floating.sampleTitle}</h4>
            <p className="mt-2 text-label font-normal text-ink-2">{c.floating.sampleBody}</p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <Button variant="secondary">{t.action.cancel}</Button>
              <Button>{t.action.shareWithDeveloper}</Button>
            </div>
          </FloatingLayer>
        </Sub>
      </Grid>

      <Grid className="gap-y-12">
        <Sub title={c.row.heading} note={c.row.note} className="lg:col-span-8">
          <div className="flex flex-col gap-3">
            {QUEUE.map((item) => (
              <QueueRow key={item.key} t={t} item={item} selected={item.key === 'creek'} />
            ))}
          </div>
        </Sub>
        <Sub title={c.evidence.heading} note={c.evidence.note} className="lg:col-span-4">
          <Specimen label={t.record.spine} className="items-stretch">
            <EvidenceCard>
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-baseline gap-x-2 text-caption text-ink-2">
                  <span className="tabular-nums">10:42</span>
                  <span className="font-normal">{t.record.actor.system}</span>
                </div>
                <div className="text-label">{t.record.entry.match}</div>
                <div>
                  <Hash hash={HASHES.match} expandLabel={t.record.expandHash} collapseLabel={t.record.collapseHash} />
                </div>
              </div>
            </EvidenceCard>
          </Specimen>
        </Sub>
      </Grid>
    </Section>
  )
}
