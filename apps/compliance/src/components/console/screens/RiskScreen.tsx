import { EmptyState, ICON_SIZE, Link, RowCard, StatusPill, SummaryCard, TabsIllustration, type Status } from '@identlayer/ui'
import { CircleAlert, CircleDashed, RefreshCw } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { countryName, Section, type ConsoleT } from '@/components/console/parts'
import { CountryListLimits } from '@/components/console/countryList'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleColumn, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, DenseSwitch, saveConsoleView, tableWords } from '@/components/console/dense'
import { BraBuilder, type BraBuilderWords, type BraSuggestionLine } from '@/components/programme/BraBuilder'
import { LevelHeadline, LevelTag, personName, programmeErrors, Sources, type ProgrammeT } from '@/components/programme/parts'
import { formatDate, plural } from '@/i18n/format'
import { businessRiskForOfficer, type BraVersionSummary, type BusinessRiskView } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

function builderWords(t: ProgrammeT): BraBuilderWords {
  const level = { low: t('shared.level.low'), medium: t('shared.level.medium'), high: t('shared.level.high') }
  return {
    level,
    strength: { strong: t('shared.strength.strong'), adequate: t('shared.strength.adequate'), weak: t('shared.strength.weak') },
    levelTag: { low: t('shared.levelTag', { level: level.low }), medium: t('shared.levelTag', { level: level.medium }), high: t('shared.levelTag', { level: level.high }) },
    notRated: t('shared.notRated'),
    suggestion: t('shared.suggestion'),
    ourMethod: t('shared.ourMethod'),
    method: {
      title: t('risk.builder.method.title'),
      methodology: t('risk.builder.method.methodology'),
      methodologyHint: t('risk.builder.method.methodologyHint'),
      appetite: t('risk.builder.method.appetite'),
      appetiteHint: t('risk.builder.method.appetiteHint'),
      national: t('risk.builder.method.national'),
      nationalHint: t('risk.builder.method.nationalHint'),
    },
    factor: {
      likelihood: t('risk.builder.factor.likelihood'),
      impact: t('risk.builder.factor.impact'),
      inherent: t('risk.builder.factor.inherent'),
      inherentHint: t('risk.builder.factor.inherentHint'),
      evidence: t('risk.builder.factor.evidence'),
      evidenceHint: t('risk.builder.factor.evidenceHint'),
      controls: t('risk.builder.factor.controls'),
      controlsHint: t('risk.builder.factor.controlsHint'),
      strength: t('risk.builder.factor.strength'),
      residual: t('risk.builder.factor.residual'),
      residualHint: t('risk.builder.factor.residualHint'),
      suggested: { low: t('risk.builder.factor.suggested', { level: level.low }), medium: t('risk.builder.factor.suggested', { level: level.medium }), high: t('risk.builder.factor.suggested', { level: level.high }) },
      suggestedNone: t('risk.builder.factor.suggestedNone'),
      rationale: t('risk.builder.factor.rationale'),
      rationaleHint: t('risk.builder.factor.rationaleHint'),
      outside: t('risk.builder.factor.outside'),
      addEvidence: t('risk.builder.factor.addEvidence'),
      added: t('risk.builder.factor.added'),
    },
    overall: {
      title: t('risk.builder.overall.title'),
      rating: t('risk.builder.overall.rating'),
      hint: t('risk.builder.overall.hint'),
      rationale: t('risk.builder.overall.rationale'),
      rationaleHint: t('risk.builder.overall.rationaleHint'),
    },
    suggestTitle: t('risk.suggest.title'),
    save: t('risk.builder.save'),
    saving: t('risk.builder.saving'),
    saved: t('risk.builder.saved'),
    unchanged: t('risk.builder.unchanged'),
    /* The second keeps a literal {n}, filled in by the builder as the count changes. */
    gapsLeft: { one: t('risk.builder.gapsLeft', plural(1)), other: t('risk.builder.gapsLeft', { count: 2, n: '{n}' }) },
    noGaps: t('risk.builder.noGaps'),
  }
}

function suggestionLines(t: ProgrammeT, view: BusinessRiskView): BraSuggestionLine[] {
  return view.suggestions.map((item) => {
    const text = t(`risk.suggest.${item.kind}`, plural(item.count))
    const percent = String(Math.round((item.count / Math.max(item.total, 1)) * 100))
    const share = item.dimension === 'transactions' ? t('risk.suggest.shareDeals', { percent }) : t('risk.suggest.shareCustomers', { percent })
    const detail = [share]
    if (item.kind === 'high_risk_countries') {
      if (item.countries.length > 0) detail.push(t('risk.suggest.countries', { countries: item.countries.map(countryName).join(', ') }))
      detail.push(t('risk.suggest.listAsOf', { date: formatDate(item.asOf) }))
    }
    return { dimension: item.dimension, text, detail, evidence: t('risk.suggest.evidenceLine', { date: formatDate(view.today), fact: text, share }) }
  })
}

function VersionRow({ t, base, version }: { t: ProgrammeT; base: string; version: BraVersionSummary }) {
  const signed = version.status === 'signed'
  return (
    <RowCard status={signed ? 'cleared' : 'progress'} statusLabel={signed ? t('risk.versions.signed') : t('risk.versions.draft')} className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" data-version={version.version}>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-label text-ink">{t('risk.versions.label', { version: String(version.version) })}</p>
        <p className="text-body text-ink-2">
          {signed && version.signedAt !== null
            ? t('risk.versions.signedBy', { name: personName(t, version.signedBy), date: formatDate(version.signedAt) })
            : t('risk.versions.savedBy', { name: personName(t, version.savedBy), date: formatDate(version.savedAt) })}
        </p>
        <p className="text-caption font-normal text-ink-2">
          {t('risk.versions.saves', plural(version.saves))}
          {version.reviewDue !== null ? `. ${t('risk.versions.reviewDue', { date: formatDate(version.reviewDue) })}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-4">
        {signed ? <LevelTag t={t} level={version.overall} /> : null}
        <StatusPill size="sm" status={signed ? 'cleared' : 'progress'} label={signed ? t('risk.versions.signed') : t('risk.versions.draft')} />
        <Link asChild>
          <NextLink href={`${base}/risk/versions/${version.version}`}>
            {t('risk.versions.open')}
            <span className="sr-only"> {t('risk.versions.openAbout', { version: String(version.version) })}</span>
          </NextLink>
        </Link>
      </div>
    </RowCard>
  )
}

const LEVEL_ORDER = { low: 0, medium: 1, high: 2 } as const

/** The versions as a dense table, newest first: the same facts as the row cards (brief 6.7). */
function VersionTable({ t, ct, base, versions }: { t: ProgrammeT; ct: ConsoleT; base: string; versions: readonly BraVersionSummary[] }) {
  const none = <span className="text-ink-2">{ct('dense.none')}</span>
  const rows: ConsoleRow[] = versions.map((version) => {
    const signed = version.status === 'signed'
    const label = t('risk.versions.label', { version: String(version.version) })
    const who = signed && version.signedAt !== null ? personName(t, version.signedBy) : personName(t, version.savedBy)
    const when = signed && version.signedAt !== null ? version.signedAt : version.savedAt
    return {
      id: String(version.version),
      cells: {
        version: { node: <span className="font-medium">{label}</span>, sort: version.version },
        status: { node: <StatusPill size="sm" status={signed ? 'cleared' : 'progress'} label={signed ? t('risk.versions.signed') : t('risk.versions.draft')} />, sort: signed ? 1 : 0 },
        who: { node: who, sort: who },
        when: { node: formatDate(when), sort: when },
        saves: { node: plural(version.saves).n, sort: version.saves },
        review: { node: version.reviewDue !== null ? formatDate(version.reviewDue) : none, sort: version.reviewDue ?? '' },
        rating: { node: signed ? <LevelTag t={t} level={version.overall} /> : none, sort: signed && version.overall !== null ? LEVEL_ORDER[version.overall] : '' },
        open: {
          node: (
            <Link asChild className="text-label">
              <NextLink href={`${base}/risk/versions/${version.version}`}>
                {t('risk.versions.open')}
                <span className="sr-only"> {t('risk.versions.openAbout', { version: String(version.version) })}</span>
              </NextLink>
            </Link>
          ),
        },
      },
    }
  })
  const columns: ConsoleColumn[] = (['version', 'status', 'who', 'when', 'saves', 'review', 'rating', 'open'] as const).map((id) => ({
    id,
    header: ct(`dense.riskVersions.${id}`),
    sortable: id !== 'open',
    ...(id === 'when' || id === 'review' ? { mono: true } : id === 'saves' ? { mono: true, align: 'end' as const } : {}),
  }))
  return <ConsoleTable testId="bra-versions-table" words={tableWords(ct, ct('dense.riskVersions.caption'))} columns={columns} rows={rows} />
}

export async function RiskScreen({ scope }: { scope: ConsoleScope }) {
  const view = await businessRiskForOfficer(scope.ctx)
  const t = await getTranslations('programme')
  const ct = await getTranslations('console')

  const factorTitle = (id: string) => t(`risk.factor.${id as 'customers'}.title`)
  const subtitle =
    view.current === null
      ? view.draft === null
        ? t('risk.subtitle.none')
        : t('risk.subtitle.draft', { version: String(view.draft.version) })
      : view.draft === null
        ? t('risk.subtitle.signed', { version: String(view.current.version) })
        : t('risk.subtitle.signedWithDraft', { version: String(view.current.version) })

  /* Nothing started yet is no status at all: the neutral card and a dashed circle, not the orange of a hold. */
  const status: { tone: Status | 'neutral'; label: string } =
    view.current === null
      ? view.draft === null
        ? { tone: 'neutral', label: t('risk.summary.statusNone') }
        : { tone: 'hold' as Status, label: t('risk.summary.statusDraft') }
      : view.review === 'overdue'
        ? { tone: 'declined' as Status, label: t('risk.summary.statusOverdue') }
        : view.review === 'due_soon'
          ? { tone: 'hold' as Status, label: t('risk.summary.statusDueSoon') }
          : { tone: 'cleared' as Status, label: t('risk.summary.statusSigned') }
  const days = view.daysToReview
  const reviewNote = days === null ? null : days < 0 ? t('risk.summary.reviewOverdueDays', plural(-days)) : days === 0 ? t('risk.summary.reviewToday') : t('risk.summary.reviewDays', plural(days))

  const gaps = view.gaps ?? []
  const gapText = gaps.map((gap) => (gap.kind === 'dimension' ? t('risk.gap.dimension', { factor: factorTitle(gap.dimension), field: t(`risk.gapField.${gap.field}`) }) : t(`risk.gap.${gap.kind}`)))
  const builderVersion = view.nextDraftVersion
  const revisingFrom = view.draft === null && view.current !== null ? view.current.version : null
  const listView = await consoleViewFor(scope)
  const newestFirst = [...view.versions].reverse()

  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <DenseHeader title={t('risk.title')} subtitle={subtitle} toggleLabel={ct('dense.toggle')} saveFailed={ct('dense.notSaved')} />
      </div>

      {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone={status.tone} label={t('risk.summary.status')} data-testid="risk-status">
          <div className="flex flex-col items-start gap-2">
            {status.tone === 'neutral' ? (
              <span className="inline-flex h-8 max-w-full items-center gap-2 rounded-full bg-mist ps-2 pe-3 text-label whitespace-nowrap text-ink-2" data-status="not-started">
                <CircleDashed aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                <span className="truncate">{status.label}</span>
              </span>
            ) : (
              <StatusPill status={status.tone} label={status.label} />
            )}
            {view.current !== null ? <p className="text-label font-normal">{t('risk.summary.versionNote', { version: String(view.current.version) })}</p> : null}
          </div>
        </SummaryCard>
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('risk.summary.overall')}>
          {view.current !== null && view.current.overall !== null ? <LevelHeadline t={t} level={view.current.overall} /> : <p className="text-label font-normal">{t('risk.summary.overallNone')}</p>}
        </SummaryCard>
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('risk.summary.review')} data-testid="risk-review">
          {view.current?.reviewDue ? (
            <div className="flex flex-col gap-1">
              <p className="text-card">{formatDate(view.current.reviewDue)}</p>
              {reviewNote !== null ? <p className="text-label font-normal">{reviewNote}</p> : null}
            </div>
          ) : (
            <p className="text-label font-normal">{t('risk.summary.reviewNone')}</p>
          )}
        </SummaryCard>
      </div>

      {view.reassessment !== null && view.current !== null ? (
        /* Ratings pass: the signed version was signed off against another high-risk country list, or before the sign-off recorded one. Icon plus words; nothing is changed (question 355). */
        <div className="flex max-w-reading flex-col gap-1 rounded-row border border-line bg-mist p-4" data-testid="bra-reassess" data-reason={view.reassessment} role="status">
          <p className="flex items-start gap-1 text-label text-ink">
            <RefreshCw aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="mt-1 shrink-0" />
            <span>{t('risk.reassess.title')}</span>
          </p>
          <p className="text-caption font-normal text-ink-2">{t(`risk.reassess.${view.reassessment}`, { version: String(view.current.version), question: '355' })}</p>
        </div>
      ) : null}

      <div className="flex max-w-reading flex-col gap-3">
        <p className="text-body text-ink">{t('risk.why')}</p>
        <Sources t={t} ct={ct} sources={view.rules.duty} />
      </div>

      {view.draft !== null && view.canSign && gaps.length === 0 ? (
        <div id="sign-off" className="flex flex-col gap-3">
          <OfficerForm
            testId="sign-off-form"
            action={scope.actions.signOffBra.bind(null, view.draft.revisionId)}
            card={{ title: t('risk.signOff.title', { version: String(view.draft.version) }), description: t('risk.signOff.body') }}
            submit={t('risk.signOff.submit')}
            submitting={t('risk.signOff.submitting')}
            done={t('risk.signOff.done')}
            errors={programmeErrors(t)}
            fields={[
              { kind: 'date', name: 'reviewDue', label: t('risk.signOff.reviewDue'), hint: t('risk.signOff.reviewHint', { date: formatDate(view.suggestedReviewDue) }), defaultValue: view.suggestedReviewDue, required: t('risk.signOff.reviewRequired') },
              { kind: 'text', name: 'smName', label: t('shared.seniorManagement.name'), hint: t('shared.seniorManagement.hint'), maxLength: 120 },
              { kind: 'text', name: 'smRole', label: t('shared.seniorManagement.role'), maxLength: 120 },
              { kind: 'date', name: 'smDate', label: t('shared.seniorManagement.date'), max: view.today },
            ]}
          />
          <Sources t={t} ct={ct} sources={[...view.rules.seniorManagement, ...view.rules.review]} />
        </div>
      ) : view.draft !== null ? (
        <Section id="sign-off" title={t('risk.signOff.title', { version: String(view.draft.version) })} description={t('risk.signOff.body')}>
          {!view.canSign ? (
            <p className="max-w-reading text-body text-ink-2" data-testid="sign-off-not-yours">
              {t('risk.signOff.notYours')}
            </p>
          ) : (
            <div className="flex max-w-reading flex-col gap-3 rounded-index bg-hold-50 p-7 text-hold-700" data-testid="sign-off-gaps">
              <p className="flex items-center gap-2 text-label">
                <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                {t('risk.signOff.gapsTitle')}
              </p>
              <p className="text-body">{t('risk.signOff.gapsBody')}</p>
              <ul className="flex list-disc flex-col gap-1 ps-6 text-body">
                {[...new Set(gapText)].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </Section>
      ) : null}

      <Section
        id="builder"
        title={view.draft !== null ? t('risk.builder.titleDraft', { version: String(view.draft.version) }) : t('risk.builder.title')}
        description={revisingFrom !== null ? t('risk.builder.descriptionRevise', { version: String(revisingFrom), next: String(builderVersion) }) : t('risk.builder.description')}
      >
        {/* Country limits pass: beside the country count the builder suggests, the list's date and what it leaves out. */}
        {view.countryList !== null && view.suggestions.some((item) => item.kind === 'high_risk_countries') ? <CountryListLimits t={ct} view={view.countryList} /> : null}
        {view.canPrepare ? (
          <BraBuilder
            initial={view.working}
            basedOnRevisionId={view.basedOnRevisionId}
            factors={view.dimensions.map((dimension) => ({
              id: dimension.id,
              title: t(`risk.factor.${dimension.id}.title`),
              question: t(`risk.factor.${dimension.id}.question`),
              sources: <Sources t={t} ct={ct} sources={dimension.sources} />,
            }))}
            suggestions={suggestionLines(t, view)}
            words={builderWords(t)}
            errors={programmeErrors(t)}
            methodSources={{
              methodology: <Sources t={t} ct={ct} sources={view.rules.methodology} />,
              appetite: <Sources t={t} ct={ct} sources={view.rules.appetite} />,
              national: <Sources t={t} ct={ct} sources={view.rules.nationalAssessment} />,
              matrix: <Sources t={t} ct={ct} sources={view.rules.likelihoodAndImpact} />,
              controls: <Sources t={t} ct={ct} sources={view.rules.controls} />,
            }}
            save={scope.actions.saveBraDraft}
          />
        ) : (
          <p className="max-w-reading text-body text-ink-2" data-testid="read-only">
            {t('shared.readOnly')}
          </p>
        )}
        {view.canPrepare && view.suggestions.length === 0 ? <p className="max-w-reading text-caption font-normal text-ink-2">{t('risk.suggest.none')}</p> : null}
      </Section>

      <Section id="versions" title={t('risk.versions.title')} description={t('risk.versions.description')}>
        {view.versions.length === 0 ? (
          <EmptyState illustration={<TabsIllustration sector="lagoon" />} message={t('risk.versions.empty')} />
        ) : (
          <DenseSwitch
            view={listView}
            cards={
              <ul className="flex flex-col gap-6" data-testid="bra-versions">
                {newestFirst.map((version) => (
                  <li key={version.version}>
                    <VersionRow t={t} base={scope.base} version={version} />
                  </li>
                ))}
              </ul>
            }
            table={<VersionTable t={t} ct={ct} base={scope.base} versions={newestFirst} />}
          />
        )}
      </Section>
    </div>
    </DenseModeProvider>
  )
}
