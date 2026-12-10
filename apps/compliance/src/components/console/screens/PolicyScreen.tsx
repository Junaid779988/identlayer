import { ICON_SIZE, cx, EmptyState, focusRing, IndexCard, Link, PageHeader, RowCard, StatusPill, TabsIllustration, formatFileSize } from '@identlayer/ui'
import { Download } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { EmptyStateJump } from '@/components/shell/EmptyStateJump'
import { Facts, Section } from '@/components/console/parts'
import { PolicyEditor, type PolicyEditorWords } from '@/components/programme/PolicyEditor'
import { personName, PolicyStatus, programmeErrors, Sources, type ProgrammeT } from '@/components/programme/parts'
import { formatDate, plural } from '@/i18n/format'
import { policyForOfficer, UseCaseError, type PolicyVersionView, type PolicyView } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'
import { ScreenTop } from './frame'

function editorWords(t: ProgrammeT, view: PolicyView): PolicyEditorWords {
  const e = (key: string) => t(`policies.detail.editor.${key}` as 'policies.detail.editor.name')
  return {
    name: e('name'),
    nameRequired: e('nameRequired'),
    owner: e('owner'),
    ownerHint: e('ownerHint'),
    ownerPlaceholder: e('ownerPlaceholder'),
    ownerRequired: e('ownerRequired'),
    reviewDue: e('reviewDue'),
    reviewHint: e('reviewHint'),
    reviewRequired: e('reviewRequired'),
    mode: e('mode'),
    modeWrite: e('modeWrite'),
    modeUpload: e('modeUpload'),
    text: e('text'),
    textHint: e('textHint'),
    textRequired: e('textRequired'),
    uploadLabel: e('uploadLabel'),
    uploadHint: e('uploadHint'),
    uploadRemove: e('uploadRemove'),
    uploadRequired: e('uploadRequired'),
    uploadWrongType: e('uploadWrongType'),
    uploadTooLarge: e('uploadTooLarge'),
    keep: t('policies.detail.editor.keep', { version: String(view.latest?.version ?? 1) }),
    submit: e('submit'),
    submitting: e('submitting'),
    done: e('done'),
  }
}

function VersionRow({ t, base, topicId, version }: { t: ProgrammeT; base: string; topicId: string; version: PolicyVersionView }) {
  const approved = version.approval !== null
  return (
    <RowCard status={approved ? 'cleared' : 'progress'} statusLabel={approved ? t('policies.status.approved') : t('policies.detail.notApproved')} className="flex flex-col gap-4" data-version={version.version}>
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-label text-ink">
            {t('policies.detail.version', { version: String(version.version) })}: {version.title}
          </p>
          <p className="text-body text-ink-2">{t('policies.detail.savedBy', { name: personName(t, version.savedBy), date: formatDate(version.savedAt) })}</p>
          {version.approval !== null ? (
            <p className="text-body text-ink-2">{t('policies.detail.approvedBy', { name: personName(t, version.approval.approvedBy), date: formatDate(version.approval.approvedAt) })}</p>
          ) : null}
          {version.approval?.seniorManagement ? (
            <p className="text-caption font-normal text-ink-2">
              {t('shared.seniorManagement.recorded', { name: version.approval.seniorManagement.name, role: version.approval.seniorManagement.role, date: formatDate(version.approval.seniorManagement.approvedOn) })}
            </p>
          ) : null}
          <p className="text-caption font-normal text-ink-2">
            {t('policies.row.owner', { name: personName(t, version.owner) })}. {t('policies.row.review', { date: formatDate(version.reviewDue) })}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-4">
          <StatusPill size="sm" status={approved ? 'cleared' : 'progress'} label={approved ? t('policies.status.approved') : t('policies.detail.notApproved')} />
        </div>
      </div>
      {version.document !== null ? (
        <div className="flex flex-col gap-1">
          <Link asChild>
            <a href={`${base}/policies/${topicId}/document/${version.version}`} download>
              <Download aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
              {t('policies.detail.download')}
              <span className="sr-only"> {t('policies.detail.downloadAbout', { version: String(version.version) })}</span>
            </a>
          </Link>
          <p className="text-caption font-normal text-ink-2">
            {t('policies.detail.document', { size: formatFileSize(version.document.size) })}. {t('policies.detail.hash')}: <span className="font-mono break-all">{version.document.sha256}</span>
          </p>
        </div>
      ) : null}
      {version.body !== null ? (
        <details className="group flex flex-col gap-3">
          <summary className={cx('w-fit cursor-pointer rounded-control text-label text-cobalt-600 underline-offset-4 hover:underline', focusRing)}>{t('policies.detail.showText')}</summary>
          <div className="mt-3 flex max-w-reading flex-col gap-3 rounded-evidence bg-mist p-4">
            {version.body.split(/\n{2,}/).map((paragraph, index) => (
              <p key={index} className="text-body whitespace-pre-line text-ink">
                {paragraph}
              </p>
            ))}
          </div>
        </details>
      ) : null}
    </RowCard>
  )
}

export async function PolicyScreen({ scope, params }: { scope: ConsoleScope; params: { topic: string } }) {
  const { topic } = params
  let view: PolicyView
  try {
    view = await policyForOfficer(scope.ctx, { topicId: topic as never })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return null
    throw error
  }
  /* The record is read, and the page has answered 404 if it is not there. The rest renders under the page's skeleton. */
  return async () => {
    const t = await getTranslations('programme')
    const ct = await getTranslations('console')
    const { row, latest } = view
    const title = t(`policies.topic.${row.topicId}.title`)
    const days = row.daysToReview
    const waiting = latest !== null && latest.approval === null ? latest : null

    return (
      <div className="flex flex-col gap-12">
        <div className="flex flex-col gap-4">
          <ScreenTop scope={scope} list="policies" label={t('shared.back', { page: t('policies.detail.back') })} />
          <PageHeader title={title} subtitle={row.title ?? t('policies.detail.subtitleMissing')} />
        </div>

        <IndexCard tab={title} sector="lagoon" data-testid="policy-facts">
          <div className="flex flex-col gap-6">
            <p className="max-w-reading text-body text-ink-2">{t(`policies.topic.${row.topicId}.body`)}</p>
            <Facts
              items={[
                [t('policies.detail.facts.status'), <PolicyStatus key="s" t={t} status={row.status} />],
                [t('policies.detail.facts.inForce'), row.approvedVersion === null ? t('policies.detail.facts.inForceNone') : t('policies.row.version', { version: String(row.approvedVersion) })],
                [t('policies.detail.facts.owner'), row.owner === null ? t('policies.detail.facts.ownerNone') : personName(t, row.owner)],
                [
                  t('policies.detail.facts.review'),
                  row.reviewDue === null ? t('policies.detail.facts.reviewNone') : days !== null && days < 0 ? `${formatDate(row.reviewDue)}, ${t('policies.row.overdueDays', plural(-days))}` : formatDate(row.reviewDue),
                ],
                [t('policies.detail.facts.approved'), row.approvedBy === null || row.approvedAt === null ? t('policies.detail.notApproved') : `${personName(t, row.approvedBy)}, ${formatDate(row.approvedAt)}`],
              ]}
            />
            {!row.always ? <p className="text-caption font-normal text-ink-2">{t('policies.ifUsed')}</p> : null}
            <Sources t={t} ct={ct} sources={row.sources} />
          </div>
        </IndexCard>

        {waiting !== null ? (
          view.canSign ? (
            <div id="approve" className="flex flex-col gap-3">
              <OfficerForm
                testId="approve-form"
                action={scope.actions.approvePolicy.bind(null, row.topicId, waiting.id)}
                card={{ title: t('policies.detail.approve.title', { version: String(waiting.version) }), description: t('policies.detail.approve.body') }}
                submit={t('policies.detail.approve.submit')}
                submitting={t('policies.detail.approve.submitting')}
                done={t('policies.detail.approve.done')}
                errors={programmeErrors(t)}
                fields={[
                  { kind: 'text', name: 'smName', label: t('shared.seniorManagement.name'), hint: t('shared.seniorManagement.hint'), maxLength: 120 },
                  { kind: 'text', name: 'smRole', label: t('shared.seniorManagement.role'), maxLength: 120 },
                  { kind: 'date', name: 'smDate', label: t('shared.seniorManagement.date'), max: view.today },
                ]}
              />
              <Sources t={t} ct={ct} sources={view.rules.approval} />
            </div>
          ) : (
            <Section id="approve" title={t('policies.detail.approve.title', { version: String(waiting.version) })}>
              <p className="max-w-reading text-body text-ink-2" data-testid="approve-not-yours">
                {t('policies.detail.approve.notYours')}
              </p>
            </Section>
          )
        ) : null}

        <Section id="editor" title={latest === null ? t('policies.detail.editor.titleNew') : t('policies.detail.editor.titleRevise')} description={t('policies.detail.editor.body')}>
          {view.canPrepare ? (
            <PolicyEditor
              base={scope.base}
              topicId={row.topicId}
              basedOnVersionId={latest?.id ?? null}
              start={{
                title: latest?.title ?? '',
                ownerUserId: latest?.ownerUserId ?? '',
                /* A review date already past is not offered again for the next version. */
                reviewDue: latest !== null && latest.reviewDue > view.today ? latest.reviewDue : '',
                body: latest?.body ?? '',
                mode: latest !== null && latest.document !== null ? 'upload' : 'write',
                canKeep: latest?.document !== null && latest?.document !== undefined,
              }}
              members={view.members.map((member) => ({ value: member.userId, label: `${member.name ?? t('shared.unnamed')}, ${t(`shared.role.${member.role}`)}` }))}
              words={editorWords(t, view)}
              errors={programmeErrors(t)}
            />
          ) : (
            <p className="max-w-reading text-body text-ink-2" data-testid="read-only">
              {t('shared.readOnly')}
            </p>
          )}
          <Sources t={t} ct={ct} sources={view.rules.review} />
        </Section>

        <Section id="versions" title={t('policies.detail.versions')}>
          {view.versions.length === 0 ? (
            <EmptyState illustration={<TabsIllustration sector="lagoon" />} message={t('policies.detail.versionsEmpty')} action={view.canPrepare ? <EmptyStateJump target="editor" label={t('policies.detail.editor.titleNew')} testId="empty-write-policy" /> : undefined} />
          ) : (
            <ul className="flex flex-col gap-3" data-testid="policy-versions">
              {view.versions.map((version) => (
                <li key={version.id}>
                  <VersionRow t={t} base={scope.base} topicId={row.topicId} version={version} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    )
  }
}
