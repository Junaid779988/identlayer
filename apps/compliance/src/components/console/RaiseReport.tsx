import { Link } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { formErrors, Section } from '@/components/console/parts'
import { backTo, type ConsoleScope } from '@/components/console/scope'
import { reportTypesForOfficer } from '@/server/usecases'

/**
 * "Raise a report" on the record the page is about: a deal on the decision
 * page, a party on the party page. The subject is the page's own record,
 * bound into the action, so the form asks only for the report and the
 * grounds. It posts to the scope's raiseReportAbout: flagSuspicion on the
 * console, deskFlagSuspicion on the desk, with their own gates (the named
 * officer, the officer approval). Shown only to someone who may decide;
 * the pages around it are for compliance only.
 */
export async function RaiseReportSection({ scope, subjectType, subjectId, description }: { scope: ConsoleScope; subjectType: 'deal' | 'party'; subjectId: string; description?: string }) {
  const { types, canDecide } = await reportTypesForOfficer(scope.ctx)
  if (!canDecide || types.length === 0) return null
  const t = await getTranslations('console')
  const reports = backTo(scope, 'reports', t('raise.toReports'))
  return (
    <Section
      id="raise"
      title={t('raise.title')}
      /* A deal page passes its record's own words (sectorNouns raiseAbout: a sale or an engagement on the desk). */
      description={description ?? (subjectType === 'deal' ? t('raise.bodyDeal') : t('raise.bodyParty'))}
      action={
        <Link asChild className="text-label">
          <NextLink href={reports.href}>{reports.label}</NextLink>
        </Link>
      }
    >
      <OfficerForm
        testId="raise-report-form"
        action={scope.actions.raiseReportAbout.bind(null, subjectType, subjectId)}
        submit={t('raise.submit')}
        submitting={t('raise.submitting')}
        done={t('raise.done')}
        errors={formErrors(t)}
        buttonVariant="secondary"
        fields={[
          {
            kind: 'radio',
            name: 'reportType',
            label: t('raise.type'),
            required: t('raise.typeRequired'),
            options: types.map((type) => ({ value: type.code, label: type.name, ...(type.description ? { hint: type.description } : {}) })),
          },
          { kind: 'textarea', name: 'reason', label: t('raise.reason'), hint: t('raise.reasonHint'), required: t('raise.reasonRequired'), maxLength: 8000 },
        ]}
      />
    </Section>
  )
}
