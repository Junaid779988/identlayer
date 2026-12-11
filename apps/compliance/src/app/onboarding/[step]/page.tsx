import { ONBOARDING_STEPS, type OnboardingStep } from '@identlayer/core'
import { ICON_SIZE, Button, IndexCard, Link, StatusPill } from '@identlayer/ui'
import { ArrowLeft, CircleDashed, Info, ShieldCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound, redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { AccountForm, type AccountErrorWords } from '@/components/account/AccountForm'
import { ActionButton } from '@/components/account/ActionButton'
import { OfficerApprovalForm } from '@/components/account/OfficerApprovalForm'
import { APPROVAL_STATUS, Note, SourceList } from '@/components/account/parts'
import { formatAmount, formatDate, plural } from '@/i18n/format'
import { homePathFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { getCaller } from '@/server/session'
import { failIfArmed } from '@/server/test-failure'
import { onboardingForOwner, planChoices, UseCaseError, type OnboardingView } from '@/server/usecases'
import { addSampleDealAction, chooseSectorAction, choosePlanAction, completeOnboardingAction, finishTeamAction, inviteAction, saveOrganisationAction } from '../actions'
import { RecordSuspense } from '@/components/shell/RecordSuspense'

export const dynamic = 'force-dynamic'

type T = Awaited<ReturnType<typeof getTranslations<'onboarding'>>>

function errorWords(t: T): AccountErrorWords {
  return {
    invalid_input: t('common.errors.invalid_input'),
    not_permitted: t('common.errors.not_permitted'),
    not_found: t('common.errors.not_found'),
    blocked: t('common.errors.blocked'),
    conflict: t('common.errors.conflict'),
    not_configured: t('common.errors.not_configured'),
    error: t('common.errors.error'),
    name_refused: t('common.errors.name_refused'),
  }
}

const isStep = (value: string): value is OnboardingStep => (ONBOARDING_STEPS as readonly string[]).includes(value)

export default async function OnboardingStepPage({ params }: { params: Promise<{ step: string }> }) {
  const page = await getPageContext('workspace')
  if (page === null) {
    const caller = await getCaller()
    redirect(caller === null ? '/sign-in' : homePathFor(caller))
  }
  const { step } = await params
  if (!isStep(step)) notFound()
  /* Test only: reaches setup's own error page (film pass; src/server/test-failure.ts). */
  failIfArmed('onboarding')
  const t = await getTranslations('onboarding')

  let view: OnboardingView
  try {
    view = await onboardingForOwner(page.ctx)
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'not_permitted') {
      return (
        <div className="flex flex-col gap-16" data-testid="onboarding-not-owner">
          <h1 className="text-section text-ink md:text-page">{t('notOwner.title')}</h1>
          <p className="max-w-reading text-body text-ink-2">{t('notOwner.body')}</p>
          <div>
            <Button asChild>
              <NextLink href={homePathFor(page.user)}>{t('notOwner.goHome')}</NextLink>
            </Button>
          </div>
        </div>
      )
    }
    throw error
  }

  const index = ONBOARDING_STEPS.indexOf(step)
  if (index > ONBOARDING_STEPS.indexOf(view.progress.next)) redirect(`/onboarding/${view.progress.next}`)

  return (
    <RecordSuspense>
      {async () => {
        const previous = index > 0 ? ONBOARDING_STEPS[index - 1] : undefined
        const back =
          previous === undefined ? undefined : (
            <Button asChild variant="quiet" icon={<ArrowLeft aria-hidden size={20} strokeWidth={1.75} />}>
              <NextLink href={`/onboarding/${previous}`}>{t('common.back')}</NextLink>
            </Button>
          )

        return (
          <div className="flex flex-col gap-16" data-step={step}>
            <div className="flex flex-col gap-6">
              <p className="text-label text-ink-2">{t('frame.title', { org: view.organisation.name })}</p>
              <SetupProgress view={view} step={step} t={t} />
            </div>
            <StepBody step={step} view={view} t={t} back={back} plans={step === 'plan' ? await planChoices(page.ctx) : []} />
            <p className="flex items-center gap-2 text-caption text-ink-2">
              <Info aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
              {t('frame.resume')}
            </p>
          </div>
        )
      }}
    </RecordSuspense>
  )
}

/**
 * Where setup stands, as a checklist of status pills (brief 6.7: the Stepper
 * is for the buyer flow and the new-deal wizard only). Setup is a list of
 * things to have done, each kept when the owner leaves and comes back, so
 * each step shows its own state: done, the one open now, or still to do.
 * Status is an icon plus a label, never colour alone.
 */
function SetupProgress({ view, step, t }: { view: OnboardingView; step: OnboardingStep; t: T }) {
  const index = ONBOARDING_STEPS.indexOf(step)
  return (
    <nav aria-label={t('frame.progress')} className="flex flex-col gap-3" data-testid="onboarding-progress">
      <p className="text-label text-ink-2 tabular-nums">{t('frame.position', { step: String(index + 1), total: String(ONBOARDING_STEPS.length) })}</p>
      <ol className="flex flex-wrap gap-2">
        {ONBOARDING_STEPS.map((id) => {
          const done = view.progress.steps.find((item) => item.id === id)?.done ?? false
          const state = id === step ? 'current' : done ? 'done' : 'to_do'
          return (
            <li key={id} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
              <StatusPill
                size="sm"
                status={state === 'current' ? 'progress' : state === 'done' ? 'cleared' : 'hold'}
                label={
                  <>
                    {t(`steps.${id}`)}
                    <span className="sr-only">{state === 'done' ? `, ${t('frame.done')}` : state === 'to_do' ? `, ${t('frame.toDo')}` : ''}</span>
                  </>
                }
              />
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function Heading({ title, body }: { title: string; body: string }) {
  return (
    <header className="flex flex-col gap-3">
      <h1 className="text-section text-ink md:text-page">{title}</h1>
      <p className="max-w-reading text-body text-ink-2">{body}</p>
    </header>
  )
}

async function StepBody({ step, view, t, back, plans }: { step: OnboardingStep; view: OnboardingView; t: T; back: ReactNode; plans: Awaited<ReturnType<typeof planChoices>> }) {
  const errors = errorWords(t)
  switch (step) {
    case 'organisation':
      return (
        <section className="flex flex-col gap-8">
          <Heading title={t('organisation.title')} body={t('organisation.body')} />
          <IndexCard className="flex flex-col gap-6">
            <AccountForm
              testId="organisation-form"
              action={saveOrganisationAction}
              next="/onboarding/sector"
              submit={t('organisation.submit')}
              submitting={t('common.saving')}
              done={t('organisation.done')}
              errors={errors}
              fields={[
                { kind: 'text', name: 'name', label: t('organisation.name'), required: t('organisation.required.name'), defaultValue: view.organisation.name, maxLength: 160 },
                { kind: 'text', name: 'licence', label: t('organisation.licence'), hint: t('organisation.licenceHint'), required: t('organisation.required.licence'), defaultValue: view.organisation.tradeLicenceNumber ?? '', mono: true, maxLength: 60 },
                { kind: 'text', name: 'authority', label: t('organisation.authority'), hint: t('organisation.authorityHint'), required: t('organisation.required.authority'), defaultValue: view.organisation.licensingAuthority ?? '', maxLength: 120 },
                {
                  kind: 'radio',
                  name: 'jurisdiction',
                  label: t('organisation.jurisdiction'),
                  required: t('organisation.required.jurisdiction'),
                  defaultValue: view.organisation.jurisdictionKind ?? '',
                  options: [
                    { value: 'mainland', label: t('organisation.mainland') },
                    { value: 'commercial_free_zone', label: t('organisation.freeZone') },
                  ],
                },
              ]}
            />
          </IndexCard>
        </section>
      )

    case 'sector':
      return (
        <section className="flex flex-col gap-8">
          <Heading title={t('sector.title')} body={t('sector.body')} />
          <IndexCard className="flex flex-col gap-6">
            <AccountForm
              testId="sector-form"
              action={chooseSectorAction}
              next="/onboarding/officer"
              submit={t('sector.submit')}
              submitting={t('common.saving')}
              done={t('sector.done')}
              errors={errors}
              secondary={back}
              fields={[
                {
                  kind: 'radio',
                  name: 'sector',
                  label: t('sector.label'),
                  required: t('sector.required'),
                  defaultValue: view.organisation.sectorPackId ?? '',
                  options: view.sectors.map((sector) => ({
                    value: sector.id,
                    label: t(`sector.names.${sector.id.replace('.', '_') as 'ae_real_estate'}`),
                    hint: sector.selectable ? `${t('sector.available')}. ${t('sector.version', { version: sector.version })}` : t('sector.coming'),
                    disabled: !sector.selectable,
                  })),
                },
              ]}
            />
          </IndexCard>
        </section>
      )

    case 'officer':
      return <OfficerStep view={view} t={t} back={back} errors={errors} />

    case 'team':
      return (
        <section className="flex flex-col gap-8">
          <Heading title={t('team.title')} body={t('team.body')} />
          <IndexCard className="flex flex-col gap-6">
            <AccountForm
              testId="invite-form"
              action={inviteAction}
              resetOnDone
              submit={t('team.invite')}
              submitting={t('team.inviting')}
              done={t('team.invited')}
              errors={errors}
              fields={[
                { kind: 'text', type: 'email', name: 'email', label: t('team.email'), required: t('team.required.email'), maxLength: 254 },
                {
                  kind: 'select',
                  name: 'role',
                  label: t('team.role'),
                  hint: t('team.roleHint'),
                  required: t('team.required.role'),
                  placeholder: t('team.rolePlaceholder'),
                  options: (['agent', 'admin', 'viewer'] as const).map((role) => ({ value: role, label: t(`team.roles.${role}`) })),
                },
              ]}
            />
            <p className="text-label text-ink-2" data-testid="invitations-sent">
              {t('team.sent', plural(view.invitationsSent))}
              {view.localMode ? ` ${t('team.localNote')}` : ''}
            </p>
          </IndexCard>
          <div className="flex flex-wrap items-start gap-3">
            {view.progress.steps.find((item) => item.id === 'team')?.done ? (
              <Button asChild>
                <NextLink href="/onboarding/plan">{t('team.continue')}</NextLink>
              </Button>
            ) : (
              <ActionButton action={finishTeamAction} label={t('team.skip')} working={t('common.saving')} next="/onboarding/plan" errors={errors} variant="secondary" testId="team-skip" />
            )}
            {back}
          </div>
        </section>
      )

    case 'plan': {
      const c = await getTranslations('common')
      const b = await getTranslations('billing')
      /* Amounts are Stripe's when billing is connected, the config's otherwise (planChoices). */
      return (
        <section className="flex flex-col gap-8">
          <Heading title={t('plan.title')} body={t('plan.body')} />
          <IndexCard className="flex flex-col gap-6">
            <AccountForm
              testId="plan-form"
              action={choosePlanAction}
              next="/onboarding/done"
              submit={t('plan.submit')}
              submitting={t('common.saving')}
              done={t('plan.done')}
              errors={errors}
              secondary={back}
              fields={[
                {
                  kind: 'radio',
                  name: 'plan',
                  label: t('plan.label'),
                  required: t('plan.required'),
                  defaultValue: view.organisation.plan ?? '',
                  options: plans.map((plan) => {
                    const amount = formatAmount(plan.monthlyPriceAed)
                    const price = amount === null ? c('money.notSet') : t('plan.perMonth', { price: c('money.aed', { amount }) })
                    return { value: plan.id, label: b(`plans.${plan.nameKey}`), hint: plan.managedService ? `${price}. ${t('plan.managed')}` : price }
                  }),
                },
              ]}
            />
          </IndexCard>
        </section>
      )
    }

    case 'done':
      return <DoneStep view={view} t={t} errors={errors} />
  }
}

async function OfficerStep({ view, t, back, errors }: { view: OnboardingView; t: T; back: ReactNode; errors: AccountErrorWords }) {
  const c = await getTranslations('console')
  const { officer } = view
  const status = officer.status
  const words = {
    name: t('officer.name'),
    nameHint: t('officer.nameHint'),
    email: t('officer.email'),
    emailHint: t('officer.emailHint'),
    reference: t('officer.reference'),
    referenceHint: t('officer.referenceHint'),
    optional: t('common.optional'),
    document: t('officer.document'),
    documentTitle: t('officer.documentTitle'),
    documentHint: t('officer.documentHint'),
    remove: t('officer.remove', { name: '{name}' }),
    rejected: t('officer.rejected'),
    submit: t('officer.submit'),
    submitting: t('officer.submitting'),
    uploaded: t('officer.uploaded'),
    required: { name: t('officer.required.name'), email: t('officer.required.email'), document: t('officer.required.document') },
    errors,
  }
  return (
    <section className="flex flex-col gap-8">
      <Heading title={t('officer.title')} body={t('officer.body')} />

      {officer.rule !== null ? (
        <IndexCard tab={t('officer.ruleTitle')} sector="lagoon" className="flex flex-col gap-4" data-testid="officer-rule">
          <p className="text-body text-ink">{officer.rule.text}</p>
          <SourceList
            sources={officer.rule.sources}
            words={{
              label: c('source.label'),
              where: (section, pageNumber) => c('source.where', { section, page: pageNumber }),
              notConfirmed: (number) => c('source.notConfirmed', { number }),
            }}
          />
          <div className="flex flex-col gap-1 border-t border-line pt-4">
            <p className="text-label text-ink">{t('officer.ruleNote')}</p>
            <p className="text-body text-ink-2">{officer.rule.note}</p>
          </div>
        </IndexCard>
      ) : null}

      {status !== 'none' ? (
        <div className="flex flex-col gap-4 rounded-index border border-line bg-canvas p-7" data-testid="officer-status">
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill status={APPROVAL_STATUS[status]} label={t(`officer.status.${status}`)} />
            {officer.officerName !== null ? <span className="text-label text-ink">{t('officer.named', { name: officer.officerName })}</span> : null}
          </div>
          {status === 'returned' && officer.returnReason !== null ? (
            <p className="text-body text-ink-2">{t('officer.statusBody.returned', { reason: t(`officer.reasons.${officer.returnReason}`) })}</p>
          ) : status === 'submitted' || status === 'approved' ? (
            <p className="text-body text-ink-2">{t(`officer.statusBody.${status}`)}</p>
          ) : null}
          <p className="flex flex-wrap gap-x-6 gap-y-1 text-caption text-ink-2 tabular-nums">
            {officer.submittedAt !== null ? <span>{t('officer.submittedOn', { date: formatDate(officer.submittedAt) })}</span> : null}
            {officer.approvedAt !== null ? <span>{t('officer.approvedOn', { date: formatDate(officer.approvedAt) })}</span> : null}
          </p>
          <Note icon={<ShieldCheck size={20} strokeWidth={1.75} />}>{t('officer.notPartyNote')}</Note>
        </div>
      ) : null}

      {status === 'none' || status === 'returned' ? (
        <IndexCard className="flex flex-col gap-6">
          {status === 'returned' ? (
            <div className="flex flex-col gap-1">
              <h2 className="text-card text-ink">{t('officer.resubmitTitle')}</h2>
              <p className="text-body text-ink-2">{officer.officerName !== null ? t('officer.resubmitBody', { name: officer.officerName }) : t('officer.resubmitUnnamed')}</p>
            </div>
          ) : null}
          <OfficerApprovalForm words={words} mode={status === 'returned' ? 'current' : 'new'} />
        </IndexCard>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {status !== 'none' ? (
          <Button asChild>
            <NextLink href="/onboarding/team">{t('officer.continue')}</NextLink>
          </Button>
        ) : null}
        {back}
      </div>
    </section>
  )
}

async function DoneStep({ view, t, errors }: { view: OnboardingView; t: T; errors: AccountErrorWords }) {
  const work = view.progress.steps.filter((item) => item.id !== 'done')
  return (
    <section className="flex flex-col gap-8">
      <Heading title={t('done.title')} body={t('done.body')} />
      <div className="grid gap-6 md:grid-cols-12">
        <IndexCard wrapperClassName="flex flex-col md:col-span-6" className="flex flex-1 flex-col gap-4" data-testid="setup-checklist">
          <h2 className="text-card text-ink">{t('done.checklist')}</h2>
          <ul className="flex flex-col gap-3">
            {work.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-4">
                <Link asChild quiet>
                  <NextLink href={`/onboarding/${item.id}`}>{t(`steps.${item.id}`)}</NextLink>
                </Link>
                <StatusPill size="sm" status={item.done ? 'cleared' : 'hold'} label={item.done ? t('steps.done') : t('officer.status.none')} />
              </li>
            ))}
          </ul>
        </IndexCard>
        <div className="flex flex-col items-start gap-4 rounded-summary bg-cobalt-50 p-8 md:col-span-6 md:mt-[var(--tab-rise)]" data-testid="done-officer">
          <h2 className="text-card text-ink">{t('done.officerTitle')}</h2>
          <StatusPill status={APPROVAL_STATUS[view.officer.status]} label={t(`officer.status.${view.officer.status}`)} />
          {view.officer.officerName !== null ? <p className="text-label text-ink">{t('officer.named', { name: view.officer.officerName })}</p> : null}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-card text-ink">{t('done.nextTitle')}</h2>
        <ul className="flex max-w-reading flex-col gap-2 text-body text-ink-2">
          <li className="flex items-start gap-2">
            <CircleDashed aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-3" />
            {t('done.nextOfficer')}
          </li>
          <li className="flex items-start gap-2">
            <CircleDashed aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-3" />
            {t('done.nextAgents')}
          </li>
        </ul>
      </div>

      {view.localMode ? (
        <IndexCard tab={t('done.sampleTitle')} sector="lagoon" className="flex flex-col gap-4" data-testid="sample-deal">
          <p className="max-w-reading text-body text-ink-2">{t('done.sampleBody')}</p>
          {view.sampleDealId !== null ? (
            <p className="flex flex-wrap items-center gap-3 text-label text-ink">
              {t('done.sampleThere')}
              <Link asChild>
                <NextLink href={`/app/deals/${view.sampleDealId}`}>{t('done.sampleOpen')}</NextLink>
              </Link>
            </p>
          ) : (
            <ActionButton action={addSampleDealAction} label={t('done.sampleAdd')} working={t('done.sampleAdding')} done={t('done.sampleAdded')} errors={errors} variant="secondary" testId="add-sample-deal" />
          )}
        </IndexCard>
      ) : null}

      <ActionButton action={completeOnboardingAction} label={t('done.finish')} working={t('done.finishing')} done={t('done.finished')} next="/app" errors={errors} testId="finish-onboarding" />
    </section>
  )
}
