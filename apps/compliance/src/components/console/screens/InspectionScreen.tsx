import { EmptyState, FilesIllustration, PageHeader, SummaryCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { Section } from '@/components/console/parts'
import { ExportForm, type ExportFormWords } from '@/components/inspection/ExportForm'
import { EmptyStateJump } from '@/components/shell/EmptyStateJump'
import { dealText, HoldsSection, PackRows, periodText, RefusalCard } from '@/components/inspection/parts'
import { formatDate, formatNumber } from '@/i18n/format'
import { INSPECTION_SOURCES } from '@identlayer/core'
import { inspectionPageForOfficer } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

const ERROR_CODES = ['invalid_input', 'not_permitted', 'not_found', 'blocked', 'conflict', 'not_configured', 'error'] as const

export async function InspectionScreen({ scope }: { scope: ConsoleScope }) {
  const view = await inspectionPageForOfficer(scope.ctx)
  const t = await getTranslations('inspection')
  const c = await getTranslations('common')
  const last = view.packs[0]

  const holds = <HoldsSection t={t} recordIds={INSPECTION_SOURCES.records} approvalIds={INSPECTION_SOURCES.officerApproval} programmeHeld={view.programmeHeld} notHeld={view.notHeld} />

  if (!view.canExport) {
    return (
      <div className="flex flex-col gap-12">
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

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <PageHeader title={t('title')} subtitle={t('subtitle')} />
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
        {view.packs.length === 0 ? <EmptyState illustration={<FilesIllustration />} message={t('history.empty')} action={<EmptyStateJump target="export-pack" label={t('export.title')} testId="empty-export-pack" />} /> : <PackRows t={t} packs={view.packs} base={scope.base} />}
      </Section>

      {holds}
    </div>
  )
}
