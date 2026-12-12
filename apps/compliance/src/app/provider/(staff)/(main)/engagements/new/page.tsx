import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { countryFormFields } from '@/components/workspace/countryFields'
import { OfficerForm } from '@/components/console/OfficerForm'
import { loadEngagementWorkspace, sectorWords, serviceLabel, WorkspaceClosed } from '@/components/sectors/engagement'
import { BackLink, formErrors, ReadOnlyNote } from '@/components/workspace/parts'
import { homePathFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { openEngagementAction } from '@/app/provider/(staff)/actions'

export const dynamic = 'force-dynamic'

/** "Open engagement": only the pack's covered services can be chosen. */
export default async function NewEngagementPage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const workspace = await loadEngagementWorkspace(page.ctx)
  if (workspace === null) return <WorkspaceClosed home={homePathFor(page.user)} />
  const t = await sectorWords(workspace.packId)
  const w = await getTranslations('workspace')
  const c = await getTranslations('common')

  return (
    <div className="flex flex-col gap-16" data-pack={workspace.packId}>
      <div className="flex flex-col gap-4">
        <BackLink href="/provider">{t('new.back')}</BackLink>
        <PageHeader title={t('new.title')} subtitle={t('new.subtitle')} />
      </div>
      {workspace.canWrite ? (
        <OfficerForm
          testId="open-engagement-form"
          action={openEngagementAction}
          submit={t('new.submit')}
          submitting={t('new.submitting')}
          done={t('new.done')}
          errors={formErrors(w)}
          fields={[
            {
              kind: 'radio',
              name: 'serviceId',
              label: t('new.service'),
              hint: t('new.serviceHint'),
              required: t('new.serviceRequired'),
              options: workspace.services.map((service) => ({ value: service.id, label: serviceLabel(t, service.id), hint: service.text })),
            },
            { kind: 'text', name: 'title', label: t('new.engagementTitle'), hint: t('new.engagementTitleHint'), required: t('new.titleRequired'), maxLength: 160 },
            { kind: 'text', name: 'reference', label: t('new.reference'), hint: t('new.referenceHint'), mono: true, maxLength: 60 },
            {
              kind: 'radio',
              name: 'clientKind',
              label: t('new.clientKind'),
              required: t('new.clientKindRequired'),
              options: (['individual', 'company', 'legal_arrangement'] as const).map((kind) => ({ value: kind, label: t(`kind.${kind}`) })),
            },
            { kind: 'text', name: 'clientName', label: t('new.clientName'), hint: t('new.clientNameHint'), required: t('new.clientNameRequired'), maxLength: 200 },
            /* Countries pass: residence for every client, nationality for a person (brief 13), from the ISO picker. */
            ...countryFormFields((key) => c(`country.${key}`), { kindField: 'clientKind' }),
          ]}
        />
      ) : (
        <ReadOnlyNote>{t('detail.readOnly')}</ReadOnlyNote>
      )}
    </div>
  )
}
