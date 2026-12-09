import { IndexCard, PageHeader, RowCard } from '@identlayer/ui'
import { ShieldCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { ASSIGNABLE_ROLES, teamForOrg } from '@/server/usecases'
import { OfficerForm } from '@/components/console/OfficerForm'
import { formErrors, ReadOnlyNote, Section } from '@/components/workspace/parts'
import { changeRoleAction, inviteMemberAction } from './actions'

export default async function TeamPage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const team = await teamForOrg(page.ctx)
  const t = await getTranslations('workspace')
  const errors = formErrors(t)
  const roleOptions = ASSIGNABLE_ROLES.map((role) => ({ value: role, label: t(`team.role.${role}`) }))

  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('team.title')} subtitle={t('team.subtitle', plural(team.members.length))} />
      {!team.canManage ? <ReadOnlyNote>{t('team.readOnly')}</ReadOnlyNote> : null}

      <Section id="officer" title={t('team.officerTitle')} description={t('team.officerDescription')}>
        {team.officers.length === 0 ? (
          <p className="max-w-reading text-body text-ink-2">{t('team.officerNone')}</p>
        ) : (
          <ul className="grid gap-6 md:grid-cols-2" data-testid="named-officers">
            {team.officers.map((officer, index) => (
              <li key={`${officer.kind}-${index}`} className="min-w-0">
                <IndexCard tab={t(`team.officerKind.${officer.kind}`)} sector="lagoon" className="flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <ShieldCheck aria-hidden size={24} strokeWidth={1.75} className="shrink-0 text-lagoon-700" />
                    <span className="text-card text-ink">{officer.name ?? t('team.unnamed')}</span>
                  </div>
                  <p className="text-label font-normal text-ink-2">
                    {officer.approvedAt !== null ? t('team.approvedOn', { date: formatDate(officer.approvedAt) }) : t('team.approvalPending')}
                  </p>
                  {officer.outsourced ? <p className="text-label font-normal text-ink-2">{t('team.outsourced')}</p> : null}
                </IndexCard>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="members" title={t('team.membersTitle')}>
        <ul className="flex flex-col gap-3" data-testid="members">
          {team.members.map((member) => {
            const name = member.name ?? t('team.unnamed')
            return (
              <li key={member.membershipId}>
                <RowCard className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-6" data-testid="member" data-role={member.role}>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-body font-medium text-ink">
                      {name}
                      {member.isYou ? <span className="ms-2 text-label font-normal text-ink-2">({t('team.you')})</span> : null}
                    </span>
                    <span className="text-label font-normal text-ink-2">
                      {t(`team.role.${member.role}`)} · {t('team.joined', { date: formatDate(member.joinedAt) })}
                    </span>
                  </div>
                  {member.roleChangeable ? (
                    <div className="md:w-72">
                      <OfficerForm
                        testId={`change-role-${member.membershipId}`}
                        action={changeRoleAction.bind(null, member.membershipId)}
                        fields={[{ kind: 'select', name: 'role', label: t('team.roleLabel', { name }), placeholder: t(`team.role.${member.role}`), options: roleOptions, required: t('team.changeRole') }]}
                        submit={t('team.changeRole')}
                        submitting={t('team.changingRole')}
                        done={t('team.roleChanged')}
                        errors={errors}
                        buttonVariant="secondary"
                      />
                    </div>
                  ) : null}
                </RowCard>
              </li>
            )
          })}
        </ul>
      </Section>

      {team.canManage ? (
        <Section id="invite" title={t('team.inviteTitle')} description={t('team.inviteDescription')}>
          <OfficerForm
            testId="invite"
            action={inviteMemberAction}
            fields={[
              { kind: 'text', name: 'email', label: t('team.email'), required: t('team.emailRequired'), maxLength: 254 },
              { kind: 'radio', name: 'role', label: t('team.inviteRole'), defaultValue: 'agent', options: roleOptions },
            ]}
            submit={t('team.invite')}
            submitting={t('team.inviting')}
            done={t('team.invited')}
            errors={errors}
          />
          {team.invitations.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h3 className="text-body font-medium text-ink">{t('team.invitationsTitle')}</h3>
              <ul className="flex flex-col gap-1 text-label font-normal text-ink-2" data-testid="invitations">
                {team.invitations.map((invitation) => (
                  <li key={invitation.id}>{t('team.invitation', { role: t(`team.role.${invitation.role}`), date: formatDate(invitation.sentAt) })}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Section>
      ) : null}
    </div>
  )
}
