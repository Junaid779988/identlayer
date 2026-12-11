import { ICON_SIZE, IndexCard, Link, StatusPill } from '@identlayer/ui'
import { FileText, FlaskConical, Radar } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { Facts, formErrors, listName, matchHref, Section, Tag } from '@/components/console/parts'
import { withMatchReturn } from '@/config/return-paths'
import type { ConsoleScope } from '@/components/console/scope'
import { formatDateTime, formatNumber, plural } from '@/i18n/format'
import { providerAlertsForOfficer, providerMatchForOfficer, providerViewForOfficer } from '@/server/usecases'

/**
 * "Identity provider" on a console party page: the checks the provider
 * holds, its view of each possible match, its monitoring and refresh
 * history, and the documents copied from it for a report, with "Copy
 * documents for a report" and "Try the owner link again" where the surface
 * offers them (the console; the desk shows the panel read-only for now).
 *
 * Officer material: the use-case refuses everyone but officers, deputies, the
 * owner and an assigned managed officer, and this renders nothing then.
 *
 *   <ProviderPanel scope={scope} partyId={party.partyId} />
 */
/** `returnPath`: the page the panel is on, carried to the match review for its back link (config/return-paths.ts, sector pass). */
export async function ProviderPanel({ scope, partyId, returnPath }: { scope: ConsoleScope; partyId: string; returnPath?: string }) {
  const view = await providerViewForOfficer(scope.ctx, { partyId }).catch(() => null)
  if (view === null) return null
  const t = await getTranslations('console')
  const errors = formErrors(t)
  const copy = scope.actions.copyProviderDocuments
  const retry = scope.actions.retryOwnerLinks
  const percent = (value: number) => formatNumber(Math.round(value * 100))

  return (
    <Section id="provider" title={t('provider.title')} description={t('provider.body')}>
      <IndexCard tab={t('provider.tab')} sector="lagoon" className="flex flex-col gap-8" data-testid="provider-panel">
        <div className="flex flex-col gap-3">
          {view.simulated ? (
            /* A sentence, not a chip: a Tag keeps to one line and would cut it short on a phone. */
            <p className="flex items-start gap-2 text-caption font-normal text-ink-2" data-testid="provider-simulated">
              <FlaskConical aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="mt-1 shrink-0" />
              <span className="min-w-0">{t('provider.simulatedNote')}</span>
            </p>
          ) : null}
          <Facts items={[[t('provider.reference'), view.providerReference ?? t('provider.noReference')]]} />
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-label text-ink">{t('provider.checks')}</h3>
          {view.checks.length === 0 ? (
            <p className="text-body text-ink-2">{t('provider.noChecks')}</p>
          ) : (
            <ul className="flex flex-col" data-testid="provider-checks">
              {view.checks.map((check) => {
                const answer = check.reviewAnswer === 'GREEN' || check.reviewAnswer === 'RED' ? check.reviewAnswer : 'none'
                return (
                  <li key={check.id} className="flex flex-col gap-2 border-t border-line py-4 last:border-b md:flex-row md:items-start md:justify-between md:gap-6">
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="text-body text-ink">{t('provider.check', { date: formatDateTime(check.startedAt), level: check.level ?? t('provider.levelNone') })}</p>
                      {check.rejectType !== null ? <p className="text-caption font-normal text-ink-2">{t(`provider.rejectType.${check.rejectType}`)}</p> : null}
                    </div>
                    <StatusPill size="sm" className="shrink-0 self-start" status={answer === 'GREEN' ? 'cleared' : answer === 'RED' ? 'declined' : 'progress'} label={t(`provider.answer.${answer}`)} />
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h3 className="text-label text-ink">{t('provider.matches')}</h3>
            <p className="max-w-reading text-label font-normal text-ink-2">{t('provider.matchesBody')}</p>
          </div>
          {view.candidates.length === 0 ? (
            <p className="text-body text-ink-2">{t('provider.noMatches')}</p>
          ) : (
            <ul className="flex flex-col" data-testid="provider-matches">
              {view.candidates.map((match) => (
                <li key={match.listEntryReference} className="flex flex-col gap-2 border-t border-line py-4 last:border-b md:flex-row md:items-start md:justify-between md:gap-6">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-body break-words text-ink">
                      {match.entryName} ({percent(match.score)}%)
                    </p>
                    <p className="text-caption font-normal text-ink-2">{listName(t, match.list)}</p>
                    <p className="text-caption font-normal text-ink-2">{match.provider.matchStatus !== null ? t('provider.matchCall', { call: match.provider.matchStatus }) : t('provider.matchNoCall')}</p>
                    {match.provider.riskLabels.length > 0 ? <p className="text-caption font-normal text-ink-2">{t('provider.riskLabels', { labels: match.provider.riskLabels.join(', ') })}</p> : null}
                    {match.provider.sourceNames.length > 0 ? <p className="text-caption font-normal break-words text-ink-2">{t('provider.sources', { sources: match.provider.sourceNames.join(', ') })}</p> : null}
                    {match.provider.fromOngoingMonitoring ? (
                      <Tag className="self-start" icon={<Radar aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>
                        {t('provider.fromMonitoring')}
                      </Tag>
                    ) : null}
                  </div>
                  <Link asChild className="shrink-0 text-label">
                    <NextLink href={returnPath === undefined ? matchHref(view.partyId, match.listEntryReference, scope.base) : withMatchReturn(matchHref(view.partyId, match.listEntryReference, scope.base), returnPath)}>
                      {t('action.review')}
                      <span className="sr-only">{t('action.about', { what: match.entryName })}</span>
                    </NextLink>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-label text-ink">{t('provider.screenings')}</h3>
          {view.screenings.length === 0 ? (
            <p className="text-body text-ink-2">{t('provider.noScreenings')}</p>
          ) : (
            <ul className="flex flex-col" data-testid="provider-screenings">
              {view.screenings.map((row) => (
                <li key={row.id} className="flex flex-col gap-1 border-t border-line py-4 last:border-b">
                  <p className="text-body text-ink">
                    {listName(t, row.list)}: {t('provider.candidates', plural(row.candidates))}
                  </p>
                  <p className="text-caption font-normal text-ink-2">
                    {row.observedAt !== null ? t('provider.readAt', { date: formatDateTime(row.observedAt) }) : null} {t('provider.recordedAt', { date: formatDateTime(row.recordedAt) })}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-label text-ink">{t('provider.timeline')}</h3>
          {view.timeline.length === 0 ? (
            <p className="text-body text-ink-2">{t('provider.noTimeline')}</p>
          ) : (
            <Facts items={view.timeline.map((item) => [formatDateTime(item.at), item.summary] as const)} />
          )}
          {view.canRetryOwnerLinks && retry !== undefined ? (
            <OfficerForm
              action={retry.bind(null, view.partyId)}
              fields={[]}
              intro={<p className="max-w-reading text-body text-ink-2">{t('provider.retry.intro')}</p>}
              submit={t('provider.retry.submit')}
              submitting={t('provider.retry.submitting')}
              done={t('provider.retry.done')}
              errors={errors}
              buttonVariant="secondary"
              testId="retry-owner-links"
            />
          ) : null}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h3 className="text-label text-ink">{t('provider.documents')}</h3>
            <p className="max-w-reading text-label font-normal text-ink-2">{t('provider.documentsBody')}</p>
          </div>
          {view.documents.length === 0 ? (
            <p className="text-body text-ink-2">{t('provider.noDocuments')}</p>
          ) : (
            <ul className="flex flex-col" data-testid="provider-documents">
              {view.documents.map((document) => (
                <li key={`${document.sha256}:${document.copiedAt}`} className="flex flex-col gap-2 border-t border-line py-4 last:border-b md:flex-row md:items-start md:justify-between md:gap-6">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="flex items-center gap-2 text-body text-ink">
                      <FileText aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
                      {t('provider.document', { type: [document.idDocType, document.idDocSubType, document.country].filter(Boolean).join(', ') || t('provider.documentTypeNone'), date: formatDateTime(document.copiedAt) })}
                    </p>
                    {document.intact ? null : <p className="text-caption font-normal text-ink-2">{t('provider.documentChanged')}</p>}
                  </div>
                  {document.intact ? (
                    <Link asChild className="shrink-0 text-label">
                      <a href={`${scope.base}/parties/${encodeURIComponent(view.partyId)}/provider-documents/${document.sha256}`} download>
                        {t('provider.openDocument')}
                      </a>
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {view.copyFor.length > 0 && copy !== undefined ? (
            <OfficerForm
              action={copy.bind(null, view.partyId)}
              card={{ title: t('provider.copy.open') }}
              intro={<p className="max-w-reading text-body text-ink-2">{t('provider.copy.intro')}</p>}
              fields={[
                {
                  kind: 'select',
                  name: 'reportId',
                  label: t('provider.copy.report'),
                  placeholder: t('provider.copy.placeholder'),
                  required: t('provider.copy.required'),
                  options: view.copyFor.map((item) => ({ value: item.reportId, label: t('provider.copy.option', { type: item.type, status: t(`reports.status.${item.status}`) }) })),
                },
              ]}
              submit={t('provider.copy.submit')}
              submitting={t('provider.copy.submitting')}
              done={t('provider.copy.done')}
              errors={errors}
              testId="copy-provider-documents"
            />
          ) : null}
        </div>
      </IndexCard>
    </Section>
  )
}

/**
 * "The provider's view" on a match page: what the identity provider said
 * about this hit (its call, risk labels, sources, whether ongoing monitoring
 * found it). Shown beside our own comparison and never applied. Renders
 * nothing for a hit the provider did not return, and for anyone the
 * use-case refuses.
 */
export async function ProviderMatchSection({ scope, partyId, listEntryReference }: { scope: ConsoleScope; partyId: string; listEntryReference: string }) {
  const detail = await providerMatchForOfficer(scope.ctx, { partyId, listEntryReference }).catch(() => null)
  if (detail === null) return null
  const t = await getTranslations('console')
  const items: Array<readonly [string, string]> = [
    [t('provider.detail.provider'), detail.name],
    [t('provider.detail.call'), detail.matchStatus ?? t('provider.matchNoCall')],
  ]
  if (detail.riskLabels.length > 0) items.push([t('provider.detail.riskLabels'), detail.riskLabels.join(', ')])
  if (detail.sourceNames.length > 0) items.push([t('provider.detail.sources'), detail.sourceNames.join(', ')])
  return (
    <Section id="provider-view" title={t('provider.detail.title')} description={t('provider.detail.body')}>
      <IndexCard tab={t('provider.tab')} sector="lagoon" className="flex flex-col gap-4" data-testid="provider-match">
        <Facts items={items} />
        {detail.fromOngoingMonitoring ? (
          <Tag className="self-start" icon={<Radar aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>
            {t('provider.fromMonitoring')}
          </Tag>
        ) : null}
        <p className="text-caption font-normal text-ink-2">{t('provider.detail.read', { date: formatDateTime(detail.observedAt ?? detail.screenedAt) })}</p>
      </IndexCard>
    </Section>
  )
}

/**
 * "Provider monitoring alerts" on the monitoring page: each officer-only
 * `screening.monitoring_alert` the provider's ongoing monitoring raised, with
 * the party it is about. The monitoring page's own lists stay as they are.
 */
export async function ProviderAlertsSection({ scope }: { scope: ConsoleScope }) {
  const view = await providerAlertsForOfficer(scope.ctx).catch(() => null)
  if (view === null) return null
  const t = await getTranslations('console')
  return (
    <Section id="provider-alerts" title={t('provider.alerts.title')} description={t('provider.alerts.body')}>
      {view.alerts.length === 0 ? (
        <p className="max-w-reading text-body text-ink-2" data-testid="provider-alerts-none">
          {view.simulated ? t('provider.alerts.simulated') : t('provider.alerts.none')}
        </p>
      ) : (
        <ul className="flex flex-col gap-6" data-testid="provider-alerts">
          {view.alerts.map((alert, index) => (
            <li key={`${alert.partyId}:${alert.at}:${index}`} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-start md:justify-between md:gap-6">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-label text-ink">
                  <Link asChild inline>
                    <NextLink href={`${scope.base}/parties/${encodeURIComponent(alert.partyId)}#provider`}>{alert.partyName}</NextLink>
                  </Link>
                </p>
                <p className="text-body text-ink-2">{alert.summary}</p>
                <p className="text-caption font-normal text-ink-2">{t('provider.alerts.at', { date: formatDateTime(alert.at) })}</p>
              </div>
              <StatusPill size="sm" className="shrink-0 self-start" status="progress" label={t('monitoring.rowFound')} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
