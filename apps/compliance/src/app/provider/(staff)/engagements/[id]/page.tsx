import { cx, FileSpine, IndexCard, PageHeader } from '@identlayer/ui'
import { isArrangementRole, PARTY_LINK_ROLES } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { countryFormFields } from '@/components/workspace/countryFields'
import { OfficerForm } from '@/components/console/OfficerForm'
import {
  EngagementSource,
  IdentityTag,
  loadEngagementWorkspace,
  orNotFound,
  OutcomePill,
  ScreenedTag,
  sectorWords,
  serviceLabel,
  StepTag,
  WorkspaceClosed,
  type SectorT,
} from '@/components/sectors/engagement'
import { actorName, BackLink, formErrors, FormDisclosure, ReadOnlyNote, Section } from '@/components/workspace/parts'
import { formatDate, formatDateTime, formatNumber, plural } from '@/i18n/format'
import { homePathFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { engagementForStaff, type StaffSpineEntry } from '@/server/usecases'
import { addEngagementOwnerAction, checkEngagementPartyAction } from '../../actions'
import { RecordSuspense } from '@/components/shell/RecordSuspense'

export const dynamic = 'force-dynamic'

type Words = { t: SectorT; errors: ReturnType<typeof formErrors> }
type WorkspaceT = Awaited<ReturnType<typeof getTranslations<'workspace'>>>

/** The spine's words: fixed per kind, never an event's stored summary (core engagementStaffSpine). */
function spineSummary(t: SectorT, entry: StaffSpineEntry): string {
  if (entry.kind === 'decision.recorded') return t(entry.outcome === 'declined' ? 'detail.spine.decision_declined' : 'detail.spine.decision_cleared')
  return t(`detail.spine.${entry.kind.replace('.', '_') as 'engagement_opened'}`)
}

/** The file spine (brief 6.7), staff-safe entries only: the same on a file with a red flag and one without. */
function StaffSpine({ t, w, entries }: { t: SectorT; w: WorkspaceT; entries: readonly StaffSpineEntry[] }) {
  return (
    <section className="mt-6 flex flex-col gap-4" aria-labelledby="spine-title" data-testid="engagement-spine">
      <div className="flex flex-col gap-1">
        <h2 id="spine-title" className="text-card text-ink">
          {t('detail.spineTitle')}
        </h2>
        <p className="text-label font-normal text-ink-2">{t('detail.spineDescription')}</p>
      </div>
      <FileSpine
        label={t('detail.spineTitle')}
        expandHashLabel={w('deal.expandHash')}
        collapseHashLabel={w('deal.collapseHash')}
        empty={t('detail.spineEmpty')}
        entries={entries.map((entry) => ({ id: entry.id, at: entry.at, timeLabel: formatDateTime(entry.at), actor: actorName(w, entry.actor), summary: spineSummary(t, entry), hash: entry.hash }))}
      />
    </section>
  )
}

function CheckButton({ words, engagementId, partyId, testId }: { words: Words; engagementId: string; partyId: string; testId: string }) {
  const { t, errors } = words
  return (
    <OfficerForm
      testId={testId}
      action={checkEngagementPartyAction.bind(null, engagementId, partyId)}
      fields={[]}
      submit={t('detail.runChecks')}
      submitting={t('detail.runningChecks')}
      done={t('detail.checksDone')}
      errors={errors}
      reasons={{ identity_not_started: t('detail.identityNotStarted') }}
      buttonVariant="secondary"
    />
  )
}

/**
 * One engagement as staff see it: the covered service and its rule, the
 * client, who owns it, where the checks stand, and the file spine (brief
 * 6.7) with staff-safe entries only. Nothing here changes when compliance
 * records a red flag, a rating, a hold or a report.
 */
export default async function EngagementPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const workspace = await loadEngagementWorkspace(page.ctx)
  if (workspace === null) return <WorkspaceClosed home={homePathFor(page.user)} />
  const { id } = await params
  const view = await orNotFound(engagementForStaff(page.ctx, { engagementId: id }))
  if (view === null) notFound()

  return (
    <RecordSuspense>
      {async () => {
        const t = await sectorWords(workspace.packId)
        const w = await getTranslations('workspace')
        const common = await getTranslations('common')
        const words: Words = { t, errors: formErrors(w) }
        const client = view.clientParty
        const canWrite = view.canWrite && view.outcome === 'with_compliance'

        return (
          <div className="flex flex-col gap-16" data-testid="engagement" data-pack={workspace.packId}>
            <div className="flex flex-col gap-4">
              <BackLink href="/provider">{t('detail.back')}</BackLink>
              <PageHeader title={view.title} subtitle={serviceLabel(t, view.serviceId)} action={<OutcomePill t={t} outcome={view.outcome} size="md" />} />
            </div>

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
                <Section id="service" title={t('service.label')}>
                  <IndexCard tab={serviceLabel(t, view.serviceId)} sector={workspace.sector}>
                    <div className="flex flex-col gap-3">
                      <p className="max-w-reading text-body text-ink">{view.service.text}</p>
                      <EngagementSource t={t} source={view.service.source} />
                      <p className="text-label font-normal text-ink-2">{t('service.controls', plural(view.controlsCount))}</p>
                    </div>
                  </IndexCard>
                </Section>

                <Section id="client" title={t('detail.clientTitle')} description={t('detail.clientDescription')}>
                  {client === null ? null : (
                    <div className="flex flex-col gap-4 rounded-index border border-line bg-canvas p-6 md:p-7" data-testid="client">
                      <div className="flex flex-col gap-1">
                        <p className="text-card break-words text-ink">{client.name}</p>
                        <p className="text-label font-normal text-ink-2">{t(`kind.${client.kind}`)}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <IdentityTag t={t} identity={client.identity} />
                        <ScreenedTag t={t} screened={client.screened} />
                      </div>
                      {canWrite ? <CheckButton words={words} engagementId={view.engagementId} partyId={client.partyId} testId="check-client" /> : null}
                    </div>
                  )}
                </Section>

                <Section id="owners" title={t('detail.ownersTitle')} description={t('detail.ownersDescription')}>
                  {client !== null && client.kind === 'individual' ? (
                    <p className="text-body text-ink-2">{t('detail.ownersNotNeeded')}</p>
                  ) : (
                    <>
                      {view.owners.length === 0 ? (
                        <p className="text-body text-ink-2">{t('detail.ownersEmpty')}</p>
                      ) : (
                        <ul className="flex flex-col gap-6" data-testid="owners">
                          {view.owners.map((owner) => (
                            <li key={owner.partyId} className={cx('flex flex-col gap-3 rounded-row border border-line bg-canvas p-4', owner.depth === 2 && 'ms-6', owner.depth > 2 && 'ms-12')}>
                              <div className="flex flex-col gap-1">
                                <p className="text-label break-words text-ink">{owner.name}</p>
                                <p className="text-caption font-normal text-ink-2">
                                  {t(`kind.${owner.kind}`)} · {t.has(`role.${owner.role}` as never) ? t(`role.${owner.role}` as never) : owner.role}
                                  {owner.ownershipPercent === null ? null : ` · ${t('detail.ownership', { percent: formatNumber(owner.ownershipPercent) })}`}
                                  {owner.isNominee ? ` · ${t('detail.nominee')}` : null}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <IdentityTag t={t} identity={owner.identity} />
                                <ScreenedTag t={t} screened={owner.screened} />
                              </div>
                              {canWrite ? <CheckButton words={words} engagementId={view.engagementId} partyId={owner.partyId} testId="check-owner" /> : null}
                            </li>
                          ))}
                        </ul>
                      )}
                      {canWrite && client !== null ? (
                        <FormDisclosure label={t('detail.addOwner')} description={t('detail.addOwnerDescription')} testId="add-owner">
                          <OfficerForm
                            testId="add-owner-form"
                            action={addEngagementOwnerAction.bind(null, view.engagementId)}
                            submit={t('detail.ownerSubmit')}
                            submitting={t('detail.ownerSubmitting')}
                            done={t('detail.ownerDone')}
                            errors={words.errors}
                            fields={[
                              {
                                kind: 'select',
                                name: 'parentPartyId',
                                label: t('detail.ownerParent'),
                                placeholder: t('detail.ownerParentPlaceholder'),
                                required: t('detail.ownerParentRequired'),
                                options: [{ value: client.partyId, label: client.name }, ...view.owners.filter((owner) => owner.kind !== 'individual').map((owner) => ({ value: owner.partyId, label: owner.name }))],
                              },
                              {
                                kind: 'radio',
                                name: 'kind',
                                label: t('detail.ownerKind'),
                                required: t('detail.ownerKindRequired'),
                                options: (['individual', 'company', 'legal_arrangement'] as const).map((kind) => ({ value: kind, label: t(`kind.${kind}`) })),
                              },
                              { kind: 'text', name: 'displayName', label: t('detail.ownerName'), required: t('detail.ownerNameRequired'), maxLength: 200 },
                              {
                                kind: 'radio',
                                name: 'role',
                                label: t('detail.ownerRole'),
                                defaultValue: 'owner',
                                /* Every role addEngagementOwner takes (PARTY_LINK_ROLES), the trust roles too (ER-058); a trust role is refused beneath anything but a trust (trusts on every surface pass). */
                                options: PARTY_LINK_ROLES.map((role) => ({ value: role, label: t(`role.${role}`), ...(isArrangementRole(role) ? { hint: t('detail.ownerRoleTrustHint') } : {}) })),
                              },
                              { kind: 'text', name: 'ownershipPercent', label: t('detail.ownerPercent'), hint: t('detail.ownerPercentHint'), maxLength: 6 },
                              /* Countries pass: the owner's residence, and a person's nationality (brief 13). */
                              ...countryFormFields((key) => common(`country.${key}`), { kindField: 'kind' }),
                            ]}
                          />
                        </FormDisclosure>
                      ) : null}
                    </>
                  )}
                </Section>
              </div>

              <aside className="flex min-w-0 flex-col gap-6 lg:col-span-4" aria-labelledby="checks-title">
                <h2 id="checks-title" className="text-card text-ink">
                  {t('detail.checksTitle')}
                </h2>
                {view.checks === null ? null : (
                  <div className="flex flex-col items-start gap-2" data-testid="checks">
                    <StepTag t={t} label={t('checks.identity')} step={view.checks.identity} />
                    <StepTag t={t} label={t('checks.owners')} step={view.checks.owners} />
                    <StepTag t={t} label={t('checks.screening')} step={view.checks.screening} />
                    <StepTag t={t} label={t('checks.ready')} step={view.checks.readyForCompliance ? 'done' : 'open'} />
                  </div>
                )}
                {/* Stacked: the aside is too narrow for a label column beside the value. */}
                <dl className="flex flex-col gap-4">
                  {(
                    [
                      [t('detail.opened'), formatDate(view.createdAt), false],
                      [t('detail.reference'), view.reference ?? t('detail.noReference'), view.reference !== null],
                    ] as const
                  ).map(([label, value, mono]) => (
                    <div key={label} className="flex flex-col gap-1">
                      <dt className="text-label font-normal text-ink-2">{label}</dt>
                      <dd className={cx('text-body break-words text-ink', mono && 'font-mono')}>{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-label font-normal text-ink-2">{t('detail.outcomeNote')}</p>
                {view.canWrite ? null : <ReadOnlyNote>{t('detail.readOnly')}</ReadOnlyNote>}
                <StaffSpine t={t} w={w} entries={view.spine} />
              </aside>
            </div>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
