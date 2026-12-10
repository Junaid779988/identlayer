import { EmptyState, Link, PageHeader, RowCard, SummaryCard, TabsIllustration, type Status } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { EmptyStateJump } from '@/components/shell/EmptyStateJump'
import { Section } from '@/components/console/parts'
import { NotConfirmed, programmeErrors, Sources, TrainingStatus, type ProgrammeT } from '@/components/programme/parts'
import { formatDate, plural } from '@/i18n/format'
import { trainingForOfficer, type CourseView, type TeamMemberTraining, type TrainingView } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

/* Whether a person must train is not confirmed for some roles: that is no status, so the row's dot stays neutral. */
const ROW_STATUS: Record<TeamMemberTraining['status'], Status | undefined> = { overdue: 'declined', outstanding: 'hold', complete: 'cleared', not_required: undefined }
const ROLE_ORDER = ['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer'] as const

function MemberRow({ t, member, courses }: { t: ProgrammeT; member: TeamMemberTraining; courses: ReadonlyMap<string, string> }) {
  /* Only the courses this person must take, or has taken. */
  const theirs = member.courses.filter((course) => course.status !== 'not_required')
  return (
    <RowCard status={ROW_STATUS[member.status]} statusLabel={t(`training.status.${member.status}`)} className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" data-member={member.userId}>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-label text-ink">
          {member.name ?? t('shared.unnamed')}, {t(`shared.role.${member.role}`)}
        </p>
        {member.requirement === 'not_confirmed' ? (
          <div className="flex">
            <NotConfirmed data-testid="viewer-not-confirmed">{t('training.team.notConfirmed')}</NotConfirmed>
          </div>
        ) : member.audience !== null ? (
          <p className="text-body text-ink-2">{t('training.team.required', { audience: t(`training.audience.${member.audience}`) })}</p>
        ) : null}
        {theirs.length === 0 ? (
          member.requirement === 'yes' ? <p className="text-caption font-normal text-ink-2">{t('training.team.noCourses')}</p> : null
        ) : (
          <ul className="flex flex-col gap-1">
            {theirs.map((course) => {
              const when = course.completedOn !== null ? t('training.team.completedOn', { date: formatDate(course.completedOn) }) : course.dueOn !== null ? t('training.team.dueOn', { date: formatDate(course.dueOn) }) : null
              return (
                <li key={course.courseId} className="text-caption font-normal text-ink-2">
                  {t('training.team.course', { course: courses.get(course.courseId) ?? course.courseId, status: t(`training.status.${course.status}`) })}
                  {when !== null ? `, ${when}` : ''}
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <TrainingStatus t={t} status={member.status} />
      </div>
    </RowCard>
  )
}

function CourseRow({ t, base, course }: { t: ProgrammeT; base: string; course: CourseView }) {
  const status: Status = course.overdue > 0 ? 'declined' : course.complete < course.required ? 'hold' : 'cleared'
  const roles = course.roles.map((role) => t(`shared.role.${role}`)).join(', ')
  return (
    <RowCard status={status} statusLabel={course.overdue > 0 ? t('training.status.overdue') : course.complete < course.required ? t('training.status.outstanding') : t('training.status.complete')} className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" data-course={course.courseId}>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-label text-ink">{course.title}</p>
        <p className="text-body text-ink-2">{t('training.courses.for', { roles })}</p>
        <p className="text-caption font-normal text-ink-2">
          {course.dueBy !== null ? t('training.courses.due', { date: formatDate(course.dueBy) }) : t('training.courses.noDue')}.{' '}
          {course.repeatMonths !== null ? t('training.courses.repeat', plural(course.repeatMonths)) : t('training.courses.once')}
        </p>
        <p className="text-caption font-normal text-ink-2">
          {t('training.courses.progress', plural(course.complete))} {t('training.courses.progressOf', { total: String(course.required) })}
          {course.overdue > 0 ? `. ${t('training.courses.overdue', plural(course.overdue))}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-4">
        <TrainingStatus t={t} status={course.overdue > 0 ? 'overdue' : course.complete < course.required ? 'outstanding' : 'complete'} />
        <Link asChild>
          <NextLink href={`${base}/training/${course.courseId}`}>
            {t('training.courses.open')}
            <span className="sr-only"> {t('training.courses.about', { course: course.title })}</span>
          </NextLink>
        </Link>
      </div>
    </RowCard>
  )
}

function courseFields(t: ProgrammeT, view: TrainingView) {
  return [
    { kind: 'text' as const, name: 'title', label: t('training.courseForm.name'), maxLength: 160, required: t('training.courseForm.nameRequired') },
    { kind: 'checkboxes' as const, name: 'content', label: t('training.courseForm.content'), hint: t('training.courseForm.contentHint'), options: view.content.map((item) => ({ value: item.id, label: t(`training.content.${item.id}`) })) },
    { kind: 'checkboxes' as const, name: 'roles', label: t('training.courseForm.roles'), hint: t('training.courseForm.rolesHint'), options: ROLE_ORDER.map((role) => ({ value: role, label: t(`shared.role.${role}`) })) },
    { kind: 'date' as const, name: 'dueBy', label: t('training.courseForm.dueBy'), hint: t('training.courseForm.dueByHint') },
    { kind: 'text' as const, name: 'repeatMonths', label: t('training.courseForm.repeat'), hint: t('training.courseForm.repeatHint'), maxLength: 2 },
  ]
}

export async function TrainingScreen({ scope }: { scope: ConsoleScope }) {
  const view = await trainingForOfficer(scope.ctx)
  const t = await getTranslations('programme')
  const ct = await getTranslations('console')
  const attention = view.counts.overdue + view.counts.outstanding
  const courseTitles = new Map(view.courses.map((course) => [course.courseId, course.title]))

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <PageHeader title={t('training.title')} subtitle={t('training.subtitle')} />
      </div>

      {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone={attention > 0 ? 'hold' : 'cleared'} label={t('training.summary.attention')} figure={String(attention)} note={t('training.summary.attentionNote')} data-testid="training-attention" />
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('training.summary.complete')} figure={String(view.counts.complete)} />
        <SummaryCard className="md:col-span-3" tone={view.counts.overdue > 0 ? 'declined' : 'lagoon'} label={t('training.summary.overdue')} figure={String(view.counts.overdue)} />
      </div>

      <div className="flex max-w-reading flex-col gap-3">
        <p className="text-body text-ink">{t('training.why')}</p>
        <div className="flex">
          <NotConfirmed data-testid="frequency-not-confirmed">{t('training.frequency')}</NotConfirmed>
        </div>
        <Sources t={t} ct={ct} sources={[...view.rules.plans, ...view.rules.audience, ...view.rules.roleSpecific, ...view.rules.framework]} />
      </div>

      <Section id="team" title={t('training.team.title')} description={t('training.team.description')}>
        {view.team.length === 0 ? (
          <EmptyState illustration={<TabsIllustration sector="lagoon" />} message={t('training.team.empty')} />
        ) : (
          <ul className="flex flex-col gap-3" data-testid="training-team">
            {view.team.map((member) => (
              <li key={member.userId}>
                <MemberRow t={t} member={member} courses={courseTitles} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="courses" title={t('training.courses.title')} description={t('training.courses.description')}>
        {view.courses.length === 0 ? (
          <EmptyState illustration={<TabsIllustration sector="lagoon" />} message={t('training.courses.empty')} action={view.canPrepare ? <EmptyStateJump target="add-course" label={t('training.courseForm.titleNew')} testId="empty-add-course" /> : undefined} />
        ) : (
          <ul className="flex flex-col gap-3" data-testid="training-courses">
            {view.courses.map((course) => (
              <li key={course.courseId}>
                <CourseRow t={t} base={scope.base} course={course} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {view.canPrepare ? (
        <div id="add-course" className="flex flex-col gap-3">
          <OfficerForm
            testId="course-form"
            action={scope.actions.saveCourse.bind(null, null)}
            card={{ title: t('training.courseForm.titleNew'), description: t('training.courseForm.body') }}
            submit={t('training.courseForm.submit')}
            submitting={t('training.courseForm.submitting')}
            done={t('training.courseForm.done')}
            errors={programmeErrors(t)}
            fields={courseFields(t, view)}
          />
          <Sources t={t} ct={ct} sources={view.content.flatMap((item) => item.sources)} />
        </div>
      ) : (
        <p className="max-w-reading text-body text-ink-2" data-testid="read-only">
          {t('shared.readOnly')}
        </p>
      )}
    </div>
  )
}
