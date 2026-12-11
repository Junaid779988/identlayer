import { EmptyState, FilesIllustration, Hash, Link, PageHeader, StatusPill, SummaryCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { Section, type ConsoleT } from '@/components/console/parts'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleColumn, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, DenseSwitch, saveConsoleView, tableWords } from '@/components/console/dense'
import { ExportForm, type ExportFormWords } from '@/components/inspection/ExportForm'
import { EmptyStateJump } from '@/components/shell/EmptyStateJump'
import { dealText, HoldsSection, PackRows, periodShortText, periodText, RefusalCard, type InspectionT } from '@/components/inspection/parts'
import { formatDate, formatNumber, formatShortDateTime } from '@/i18n/format'
import { INSPECTION_SOURCES } from '@identlayer/core'
import { inspectionPageForOfficer, type InspectionPackSummary } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

const ERROR_CODES = ['invalid_input', 'not_permitted', 'not_found', 'blocked', 'conflict', 'not_configured', 'error'] as const

/** The packs exported, as a dense table: the same facts as the row cards (brief 6.7). */
function PackTable({ t, ct, base, packs }: { t: InspectionT; ct: ConsoleT; base: string; packs: readonly InspectionPackSummary[] }) {
  const none = <span className="text-ink-2">{ct('dense.none')}</span>
  const rows: ConsoleRow[] = packs.map((pack) => {
    const period = pack.period ? periodText(t, pack.period) : t('history.periodUnknown')
    /* Short dates on one line each (layout polish): the long form ("1 December 2026 to 10 December 2026") wrapped to five lines at 390 and made every row as tall. The open link keeps the long form for screen readers. */
    const periodShort = pack.period ? periodShortText(t, pack.period) : t('history.periodUnknown')
    const exported = formatShortDateTime(pack.exportedAt)
    const scopeText = pack.scope === null ? null : pack.scope.kind === 'selected' ? t('scope.selectedCount', { deals: formatNumber(pack.scope.deals), parties: formatNumber(pack.scope.parties) }) : t('scope.all')
    return {
      id: pack.packId,
      cells: {
        period: { node: <span className="font-medium whitespace-nowrap">{periodShort}</span>, sort: pack.period?.from ?? '' },
        exported: { node: <span className="whitespace-nowrap">{exported}</span>, sort: pack.exportedAt },
        by: { node: pack.exportedBy === null ? none : <span className="whitespace-nowrap">{pack.exportedBy}</span>, sort: pack.exportedBy ?? '' },
        scope: { node: scopeText ?? none, sort: scopeText ?? '' },
        deals: { node: pack.deals !== null ? formatNumber(pack.deals) : none, sort: pack.deals ?? '' },
        reports: { node: pack.reports !== null ? formatNumber(pack.reports) : none, sort: pack.reports ?? '' },
        hash: { node: <Hash hash={pack.rootHash} expandLabel={t('detail.expandHash')} collapseLabel={t('detail.collapseHash')} /> },
        status: { node: <StatusPill size="sm" status={pack.intact ? 'cleared' : 'declined'} label={pack.intact ? t('history.intact') : t('history.changed')} />, sort: pack.intact ? 1 : 0 },
        open: {
          node: (
            <Link asChild className="text-label">
              <NextLink href={`${base}/inspection/${encodeURIComponent(pack.packId)}`}>
                {t('history.open')}
                <span className="sr-only">, {t('history.openAbout', { period })}</span>
              </NextLink>
            </Link>
          ),
        },
      },
    }
  })
  const columns: ConsoleColumn[] = (['period', 'exported', 'by', 'scope', 'deals', 'reports', 'hash', 'status', 'open'] as const).map((id) => ({
    id,
    header: ct(`dense.inspection.${id}`),
    sortable: id !== 'open' && id !== 'hash',
    ...(id === 'exported' || id === 'hash' ? { mono: true } : id === 'deals' || id === 'reports' ? { mono: true, align: 'end' as const } : {}),
  }))
  return <ConsoleTable testId="inspection-packs-table" words={tableWords(ct, ct('dense.inspection.caption'))} columns={columns} rows={rows} />
}

export async function InspectionScreen({ scope }: { scope: ConsoleScope }) {
  const view = await inspectionPageForOfficer(scope.ctx)
  const t = await getTranslations('inspection')
  const c = await getTranslations('common')
  const last = view.packs[0]

  const holds = <HoldsSection t={t} recordIds={INSPECTION_SOURCES.records} approvalIds={INSPECTION_SOURCES.officerApproval} programmeHeld={view.programmeHeld} notHeld={view.notHeld} />

  if (!view.canExport) {
    return (
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-6">
          {scope.banner}
          <PageHeader title={t('title')} subtitle={t('subtitle')} />
        </div>
        <RefusalCard t={t} reason={view.refusal ?? 'not_named_officer'} />
        {holds}
      </div>
    )
  }

  const words: ExportFormWords = {
    title: t('export.title'),
    body: t('export.body'),
    from: t('export.from'),
    fromHint: t('export.fromHint'),
    fromRequired: t('export.fromRequired'),
    to: t('export.to'),
    toHint: t('export.toHint'),
    toRequired: t('export.toRequired'),
    scope: t('export.scope'),
    scopeAll: t('export.scopeAll'),
    scopeAllHint: t('export.scopeAllHint'),
    scopeSelected: t('export.scopeSelected'),
    scopeSelectedHint: t('export.scopeSelectedHint'),
    deals: t('export.deals'),
    dealsHint: t('export.dealsHint'),
    parties: t('export.parties'),
    partiesHint: t('export.partiesHint'),
    noChoices: t('export.noChoices'),
    chooseOne: t('export.chooseOne'),
    submit: t('export.submit'),
    submitting: t('export.submitting'),
    done: t('export.done'),
    errors: Object.fromEntries(ERROR_CODES.map((code) => [code, t(`errors.${code}`)])) as ExportFormWords['errors'],
  }
  const noDeal = t('pdf.noDeal')
  const ct = await getTranslations('console')
  const listView = await consoleViewFor(scope)

  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <DenseHeader title={t('title')} subtitle={t('subtitle')} toggleLabel={ct('dense.toggle')} saveFailed={ct('dense.notSaved')} />
      </div>
      <p className="max-w-reading text-body text-ink-2">{t('intro')}</p>

      {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone="lagoon" label={t('summary.last')} data-testid="inspection-last">
          {last ? (
            <div className="flex flex-col gap-1">
              <p className="text-card">{formatDate(last.exportedAt)}</p>
              {last.period ? <p className="text-label font-normal">{t('summary.lastNote', { period: periodText(t, last.period) })}</p> : null}
            </div>
          ) : (
            <p className="text-card">{t('summary.lastNone')}</p>
          )}
        </SummaryCard>
        <SummaryCard className="md:col-span-3" tone="cobalt" label={t('summary.packs')} figure={formatNumber(view.packs.length)} data-testid="inspection-count" />
        <SummaryCard className="md:col-span-3" tone="hold" label={t('summary.notHeld')} figure={formatNumber(view.notHeld.length)} note={t('summary.notHeldNote')} />
      </div>

      <ExportForm
        id="export-pack"
        base={scope.base}
        words={words}
        action={scope.actions.exportInspectionPack}
        today={view.today}
        defaultFrom={`${view.today.slice(0, 7)}-01`}
        deals={view.deals.map((deal) => ({ value: deal.dealId, label: dealText(c, deal, noDeal) }))}
        parties={view.parties.map((party) => ({ value: `${party.partyId}`, label: t('export.partyOption', { name: party.name, side: t(`side.${party.side}`), deal: dealText(c, party.deal, noDeal) }) }))}
      />

      <Section id="packs" title={t('history.title')} description={t('history.body')}>
        {view.packs.length === 0 ? <EmptyState illustration={<FilesIllustration />} message={t('history.empty')} action={<EmptyStateJump target="export-pack" label={t('export.title')} testId="empty-export-pack" />} /> : <DenseSwitch view={listView} cards={<PackRows t={t} packs={view.packs} base={scope.base} />} table={<PackTable t={t} ct={ct} base={scope.base} packs={view.packs} />} />}
      </Section>

      {holds}
    </div>
    </DenseModeProvider>
  )
}
