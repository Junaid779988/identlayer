import { EmptyState, IndexCard, OrbitIllustration, PageHeader } from '@identlayer/ui'
import { ShieldCheck, TriangleAlert } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Note, Section, StatePill } from '@/components/account/parts'
import { OfficerForm } from '@/components/console/OfficerForm'
import { FormDisclosure } from '@/components/workspace/parts'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { desksForPlatform, type DeskPerson } from '@/server/usecases'
import { addDeskOfficerAction, assignDeskOfficerAction } from '@/app/admin/actions'
import { adminErrors } from '@/app/admin/errors'

export const dynamic = 'force-dynamic'

/**
 * Managed service desks: who works on each desk and which brokerage
 * clients each desk officer is named for or assists. Platform owners and
 * admins only. Every change is a new officer-only event on the desk's and
 * the client's record, with the reason kept as a fingerprint.
 */
export default async function AdminDesks() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const { desks, clients } = await desksForPlatform(page.ctx)
  const t = await getTranslations('admin')
  const errors = adminErrors(t)
  const personName = (person: DeskPerson) => person.name ?? t('desks.nameUnknown')
  /*
   * Copy pass (11 December 2026): the managed service flag on a client's plan (desksForPlatform `plan`) is read
   * here. A client on a self-serve plan can still be given a desk officer; the platform team is warned, not blocked.
   */
  const selfServe = clients.filter((client) => client.plan === 'self_serve')
  const selfServeWarning =
    selfServe.length === 0 ? undefined : (
      <Note icon={<TriangleAlert size={20} strokeWidth={1.75} />} tone="hold" testId="desk-self-serve-warning">
        {t('desks.selfServeWarning', { ...plural(selfServe.length), names: new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(selfServe.map((client) => client.name)) })}
      </Note>
    )
  const role = (value: string) => (['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer'].includes(value) ? t(`desks.role.${value as 'officer'}`) : value)

  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('desks.title')} subtitle={t('desks.subtitle', plural(desks.length))} />
      <Note icon={<ShieldCheck size={20} strokeWidth={1.75} />}>{t('desks.privacy')}</Note>
      {desks.length === 0 ? (
        <EmptyState illustration={<OrbitIllustration />} message={t('desks.empty')} />
      ) : (
        <ul className="flex flex-col gap-6" data-testid="desks">
          {desks.map((desk) => (
            <li key={desk.orgId} data-desk={desk.name}>
              <IndexCard tab={t('home.type.managed_service')} sector="cobalt" className="flex flex-col gap-8">
                <h2 className="text-card text-ink">{desk.name}</h2>
                <div className="grid gap-8 xl:grid-cols-2">
                  <div className="flex flex-col gap-3">
                    <h3 className="text-label text-ink">{t('desks.officers')}</h3>
                    {desk.officers.length === 0 ? (
                      <p className="text-body text-ink-2">{t('desks.noOfficers')}</p>
                    ) : (
                      <ul className="flex flex-col divide-y divide-line border-y border-line" data-testid="desk-officers">
                        {desk.officers.map((officer) => (
                          <li key={officer.userId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                            <span className="text-body text-ink">{personName(officer)}</span>
                            <span className="text-caption text-ink-2">{role(officer.role)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex flex-col gap-3">
                    <h3 className="text-label text-ink">{t('desks.assignments')}</h3>
                    {desk.assignments.length === 0 ? (
                      <p className="text-body text-ink-2">{t('desks.noAssignments')}</p>
                    ) : (
                      <ul className="flex flex-col divide-y divide-line border-y border-line" data-testid="desk-assignments">
                        {desk.assignments.map((row) => (
                          <li key={row.id} className="flex flex-col gap-1 py-3" data-client={row.clientName} data-assignment={row.namedAsOfficer ? 'named' : 'assisting'}>
                            <span className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-body text-ink">{row.clientName}</span>
                              <StatePill status={row.namedAsOfficer ? 'cleared' : 'progress'} label={row.namedAsOfficer ? t('desks.named') : t('desks.assisting')} />
                            </span>
                            <span className="text-caption text-ink-2 tabular-nums">
                              {personName(row.person)}. {t('desks.since', { date: formatDate(row.since) })}
                            </span>
                            {/* Trusts leftovers pass: the plan recorded when the assignment was made, never today's plan in its place. */}
                            {row.clientPlan === 'self_serve' ? (
                              <span className="flex items-center gap-2 text-caption text-ink-2" data-testid="desk-assignment-self-serve">
                                <TriangleAlert aria-hidden size={20} strokeWidth={1.75} />
                                {t('desks.selfServeAssigned')}
                              </span>
                            ) : row.clientPlan === null ? (
                              <span className="text-caption text-ink-2" data-testid="desk-assignment-plan-unrecorded">
                                {t('desks.planNotRecorded')}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-4 border-t border-line pt-6 md:flex-row md:flex-wrap">
                  <FormDisclosure label={t('desks.addOfficer')} description={t('desks.addOfficerDescription')} testId="desk-add-officer">
                    <OfficerForm
                      testId="desk-add-officer-form"
                      action={addDeskOfficerAction.bind(null, desk.orgId)}
                      submit={t('desks.addSubmit')}
                      submitting={t('desks.addSubmitting')}
                      done={t('desks.addDone')}
                      errors={errors}
                      fields={[
                        { kind: 'text', name: 'name', label: t('desks.officerName'), required: t('desks.officerNameRequired'), maxLength: 120 },
                        { kind: 'text', name: 'email', label: t('desks.officerEmail'), required: t('desks.officerEmailRequired'), maxLength: 254 },
                        {
                          kind: 'radio',
                          name: 'role',
                          label: t('desks.officerRole'),
                          defaultValue: 'officer',
                          options: [
                            { value: 'officer', label: t('desks.role.officer'), hint: t('desks.roleOfficerHint') },
                            { value: 'deputy_officer', label: t('desks.role.deputy_officer'), hint: t('desks.roleDeputyHint') },
                          ],
                        },
                      ]}
                    />
                  </FormDisclosure>
                  {desk.officers.length > 0 && clients.length > 0 ? (
                    <FormDisclosure label={t('desks.assign')} description={t('desks.assignDescription')} testId="desk-assign">
                      <OfficerForm
                        testId="desk-assign-form"
                        action={assignDeskOfficerAction.bind(null, desk.orgId)}
                        submit={t('desks.assignSubmit')}
                        submitting={t('desks.assignSubmitting')}
                        done={t('desks.assignDone')}
                        errors={errors}
                        intro={selfServeWarning}
                        fields={[
                          { kind: 'select', name: 'clientOrgId', label: t('desks.client'), placeholder: t('desks.clientPlaceholder'), required: t('desks.clientRequired'), options: clients.map((client) => ({ value: client.orgId, label: client.plan === 'self_serve' ? t('desks.selfServeOption', { name: client.name }) : client.name })) },
                          { kind: 'select', name: 'userId', label: t('desks.person'), placeholder: t('desks.personPlaceholder'), required: t('desks.personRequired'), options: desk.officers.filter((officer) => officer.role === 'officer' || officer.role === 'deputy_officer').map((officer) => ({ value: officer.userId, label: `${personName(officer)}, ${role(officer.role)}` })) },
                          {
                            kind: 'radio',
                            name: 'assignment',
                            label: t('desks.assignment'),
                            defaultValue: 'named',
                            options: [
                              { value: 'named', label: t('desks.assignmentNamed'), hint: t('desks.assignmentNamedHint') },
                              { value: 'assisting', label: t('desks.assignmentAssisting'), hint: t('desks.assignmentAssistingHint') },
                              { value: 'none', label: t('desks.assignmentNone'), hint: t('desks.assignmentNoneHint') },
                            ],
                          },
                          { kind: 'textarea', name: 'reason', label: t('desks.reason'), hint: t('desks.reasonHint'), required: t('desks.reasonRequired'), rows: 3, maxLength: 500 },
                        ]}
                      />
                    </FormDisclosure>
                  ) : null}
                </div>
              </IndexCard>
            </li>
          ))}
        </ul>
      )}
      <Section id="clients" title={t('desks.clients')}>
        {clients.length === 0 ? (
          <p className="text-body text-ink-2">{t('desks.noClients')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line border-y border-line" data-testid="desk-clients">
            {clients.map((client) => (
              <li key={client.orgId} className="flex flex-wrap items-center justify-between gap-2 py-3" data-client={client.name} data-plan={client.plan}>
                <span className="flex flex-col gap-1">
                  <span className="text-body text-ink">{client.name}</span>
                  <span className="text-caption text-ink-2" data-testid="desk-client-plan">
                    {t(`desks.plan.${client.plan}`)}
                  </span>
                </span>
                <span className="text-caption text-ink-2">
                  {client.namedBy === null ? t('desks.clientNone') : t('desks.clientNamed', { name: personName(client.namedBy.person), desk: client.namedBy.deskName })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
