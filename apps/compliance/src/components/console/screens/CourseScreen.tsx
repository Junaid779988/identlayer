import { EmptyState, IndexCard, PageHeader, RowCard, TabsIllustration, type Status } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { OfficerForm } from '@/components/console/OfficerForm'
import { Facts, Section } from '@/components/console/parts'
import { personName, programmeErrors, Sources, TrainingStatus } from '@/components/programme/parts'
import { formatDate, plural } from '@/i18n/format'
import { courseForOfficer, UseCaseError, type CourseDetailView } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'
import { ScreenTop } from './frame'

/* "Not confirmed" is no status, so the row's dot stays neutral. */
const ROW_STATUS: Record<CourseDetailView['members'][number]['status'], Status | undefined> = { overdue: 'declined', outstanding: 'hold', complete: 'cleared', not_required: undefined }

export async function CourseScreen({ scope, params }: { scope: ConsoleScope; params: { courseId: string } }) {
  const { courseId } = params
  let view: CourseDetailView
  try {
    view = await courseForOfficer(scope.ctx, { courseId })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return null
    throw error
  }
  /* The record is read, and the page has answered 404 if it is not there. The rest renders under the page's skeleton. */
  return async () => {
    const t = await getTranslations('programme')
    const ct = await getTranslations('console')
    const { course } = view
    const covered = view.content.filter((item) => course.content.includes(item.id))

    return (
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-4">
          <ScreenTop scope={scope} list="training" label={t('shared.back', { page: t('training.course.back') })} />
          <PageHeader title={course.title} subtitle={`${t('training.courses.progress', plural(course.complete))} ${t('training.courses.progressOf', { total: String(course.required) })}`} />
        </div>

        <IndexCard tab={t('training.course.tab')} sector="lagoon" data-testid="course-facts">
          <div className="flex flex-col gap-6">
            <Facts
              items={[
                [
                  t('training.course.facts.content'),
                  covered.length === 0 ? (
                    t('risk.version.empty')
                  ) : (
                    <ul key="c" className="flex list-disc flex-col gap-1 ps-6">
                      {covered.map((item) => (
                        <li key={item.id}>{t(`training.content.${item.id}`)}</li>
                      ))}
                    </ul>
                  ),
                ],
                [t('training.course.facts.roles'), course.roles.map((role) => t(`shared.role.${role}`)).join(', ')],
                [t('training.course.facts.due'), course.dueBy === null ? t('training.courses.noDue') : formatDate(course.dueBy)],
                [t('training.course.facts.repeat'), course.repeatMonths === null ? t('training.courses.once') : t('training.courses.repeat', plural(course.repeatMonths))],
              ]}
            />
            <Sources t={t} ct={ct} sources={covered.flatMap((item) => item.sources)} />
          </div>
        </IndexCard>

        {view.canPrepare && view.allMembers.length > 0 ? (
          <OfficerForm
            testId="record-form"
            action={scope.actions.recordTraining.bind(null, course.courseId)}
            card={{ title: t('training.record.title'), description: t('training.record.body') }}
            submit={t('training.record.submit')}
            submitting={t('training.record.submitting')}
            done={t('training.record.done')}
            errors={programmeErrors(t)}
            fields={[
              /* No `required` here: the form's own check is for text fields. The use-case refuses an empty list. */
              { kind: 'checkboxes', name: 'userIds', label: t('training.record.people'), options: view.allMembers.map((member) => ({ value: member.userId, label: `${member.name ?? t('shared.unnamed')}, ${t(`shared.role.${member.role}`)}` })) },
              { kind: 'date', name: 'completedOn', label: t('training.record.date'), max: view.today, required: t('training.record.dateRequired') },
              { kind: 'textarea', name: 'evidence', label: t('training.record.evidence'), hint: t('training.record.evidenceHint'), rows: 3, maxLength: 1000, required: t('training.record.evidenceRequired') },
            ]}
          />
        ) : !view.canPrepare ? (
          <p className="max-w-reading text-body text-ink-2" data-testid="read-only">
            {t('shared.readOnly')}
          </p>
        ) : null}

        <Section id="people" title={t('training.course.people')} description={t('training.course.peopleBody')}>
          {view.members.length === 0 ? (
            <EmptyState illustration={<TabsIllustration sector="lagoon" />} message={t('training.course.peopleEmpty')} />
          ) : (
            <ul className="flex flex-col gap-6" data-testid="course-people">
              {view.members.map((member) => (
                <li key={member.userId}>
                  <RowCard status={ROW_STATUS[member.status]} statusLabel={t(`training.status.${member.status}`)} className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" data-member={member.userId}>
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="text-label text-ink">
                        {member.name ?? t('shared.unnamed')}, {t(`shared.role.${member.role}`)}
                      </p>
                      {member.dueOn !== null && member.status !== 'complete' ? <p className="text-body text-ink-2">{t('training.team.dueOn', { date: formatDate(member.dueOn) })}</p> : null}
                      {member.history.length === 0 ? (
                        <p className="text-caption font-normal text-ink-2">{t('training.course.historyNone')}</p>
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {member.history.map((entry) => (
                            <li key={`${entry.recordedAt}:${entry.completedOn}`} className="text-caption font-normal break-words text-ink-2">
                              {t('training.course.history', { date: formatDate(entry.completedOn), evidence: entry.evidence, name: personName(t, entry.recordedBy) })}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center">
                      <TrainingStatus t={t} status={member.status} />
                    </div>
                  </RowCard>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    )
  }
}
