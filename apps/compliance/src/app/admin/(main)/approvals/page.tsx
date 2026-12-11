import { ICON_SIZE, IndexCard, Link, PageHeader } from '@identlayer/ui'
import { FileText, ShieldCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { ConfirmAction } from '@/components/account/ConfirmAction'
import { APPROVAL_STATUS, Note, StatePill } from '@/components/account/parts'
import { OFFICER_APPROVAL_RETURN_REASONS } from '@identlayer/core'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { approvalsForPlatform } from '@/server/usecases'
import { acceptApprovalAction, returnApprovalAction } from '@/app/admin/actions'
import { adminErrors } from '@/app/admin/errors'

export const dynamic = 'force-dynamic'

export default async function AdminApprovals() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const items = await approvalsForPlatform(page.ctx)
  const t = await getTranslations('admin')
  const errors = adminErrors(t)
  const waiting = items.filter((item) => item.waiting).length
  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('approvals.title')} subtitle={t('approvals.subtitle', plural(waiting))} />
      <Note icon={<ShieldCheck size={20} strokeWidth={1.75} />}>{t('approvals.body')}</Note>
      {items.length === 0 ? (
        <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2">{t('approvals.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-6" data-testid="approvals">
          {items.map(({ orgId, orgName, approval, officerName, outsourced, replaces, waiting: isWaiting }) => (
            <li key={`${orgId}:${approval.submissionId}`} data-org={orgName}>
              <IndexCard tab={isWaiting ? t('approvals.waiting') : t('approvals.checked')} sector={isWaiting ? 'cobalt' : 'lagoon'} className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-card text-ink">{orgName}</h2>
                  <StatePill status={APPROVAL_STATUS[approval.status]} label={t(`approval.${approval.status}`)} />
                </div>
                <p className="flex flex-wrap gap-x-6 gap-y-1 text-caption text-ink-2 tabular-nums">
                  {approval.submittedAt !== null ? <span>{t('approvals.uploaded', { date: formatDate(approval.submittedAt) })}</span> : null}
                  {approval.approvedAt !== null ? <span>{t('approvals.approvedOn', { date: formatDate(approval.approvedAt) })}</span> : null}
                  {approval.returnedAt !== null && approval.status === 'returned' ? <span>{t('approvals.returnedOn', { date: formatDate(approval.returnedAt) })}</span> : null}
                </p>
                <p className="text-body text-ink" data-testid="approval-officer">
                  {officerName !== null ? t('approvals.officer', { name: officerName }) : t('approvals.officerUnknown')}
                </p>
                {/* Leftovers pass: what accepting changes. An outsourced desk officer, and the approval this upload replaces while it waits. */}
                {outsourced ? <p className="text-body text-ink" data-testid="approval-outsourced">{t('approvals.outsourced')}</p> : null}
                {replaces !== null && approval.status !== 'approved' ? <p className="text-body text-ink" data-testid="approval-replaces">{replaces.officerName !== null ? t('approvals.replaces', { name: replaces.officerName, date: formatDate(replaces.approvedAt) }) : t('approvals.replacesUnnamed', { date: formatDate(replaces.approvedAt) })}</p> : null}
                <p className="text-body text-ink-2">{approval.supervisorReference !== null ? t('approvals.reference', { reference: approval.supervisorReference }) : t('approvals.noReference')}</p>
                {approval.status === 'returned' && approval.returnReason !== null ? <p className="text-body text-ink">{t(`approvals.reasons.${approval.returnReason}`)}</p> : null}
                <div className="flex flex-wrap items-center gap-3">
                  {approval.submissionId !== null && approval.documentPath !== null ? (
                    <Link href={`/admin/approvals/document/${encodeURIComponent(orgId)}/${encodeURIComponent(approval.submissionId)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2">
                      <FileText aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                      {t('approvals.open')}
                    </Link>
                  ) : null}
                </div>
                {isWaiting && approval.submissionId !== null ? (
                  <div className="flex flex-wrap gap-3 border-t border-line pt-4">
                    <ConfirmAction
                      trigger={t('approvals.accept')}
                      triggerVariant="primary"
                      title={t('approvals.acceptTitle')}
                      description={t('approvals.acceptBody')}
                      confirm={t('approvals.accept')}
                      working={t('approvals.accepting')}
                      done={t('approvals.accepted')}
                      cancel={t('common.cancel')}
                      closeLabel={t('common.close')}
                      errors={errors}
                      action={acceptApprovalAction.bind(null, orgId, approval.submissionId)}
                      testId="accept-approval"
                    />
                    <ConfirmAction
                      trigger={t('approvals.return')}
                      title={t('approvals.returnTitle')}
                      description={t('approvals.returnBody')}
                      confirm={t('approvals.return')}
                      working={t('approvals.returning')}
                      done={t('approvals.returned')}
                      cancel={t('common.cancel')}
                      closeLabel={t('common.close')}
                      errors={errors}
                      input={{ kind: 'choice', label: t('approvals.reason'), required: t('approvals.reasonRequired'), options: OFFICER_APPROVAL_RETURN_REASONS.map((reason) => ({ value: reason, label: t(`approvals.reasons.${reason}`) })) }}
                      action={returnApprovalAction.bind(null, orgId, approval.submissionId)}
                      testId="return-approval"
                    />
                  </div>
                ) : null}
              </IndexCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
