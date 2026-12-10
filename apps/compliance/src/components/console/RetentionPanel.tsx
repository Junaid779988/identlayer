import { ICON_SIZE, IndexCard, StatusPill } from '@identlayer/ui'
import { Archive, Lock } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { OfficerForm } from '@/components/console/OfficerForm'
import { actorName, Facts, formErrors, Section, SourceCite } from '@/components/console/parts'
import type { ConsoleScope } from '@/components/console/scope'
import { formatDate, formatDateTime } from '@/i18n/format'
import { RETENTION_EVENT_KINDS, retentionForOfficer, type RetentionEventKindInput } from '@/server/usecases'

/**
 * "Retention" on a console record (a deal or a party): how long it must be
 * kept and from which event, the retention events on record, and the legal
 * holds. Officer material, so it renders nothing for anyone the use-case
 * refuses. The named officer places and releases holds where the surface
 * offers the actions: the console and, through the desk use-cases, the desk's client console.
 *
 *   <RetentionPanel scope={scope} subjectType="party" subjectId={party.partyId} />
 */
const isEventKind = (kind: string): kind is RetentionEventKindInput => (RETENTION_EVENT_KINDS as readonly string[]).includes(kind)

export async function RetentionPanel({ scope, subjectType, subjectId }: { scope: ConsoleScope; subjectType: 'deal' | 'party'; subjectId: string }) {
  const view = await retentionForOfficer(scope.ctx, { subjectType, subjectId }).catch(() => null)
  if (view === null) return null
  const t = await getTranslations('console')
  const errors = formErrors(t)
  const live = view.holds.find((hold) => hold.releasedAt === null) ?? null
  const place = scope.actions.placeLegalHold
  const release = scope.actions.releaseLegalHold
  const eventLabel = (kind: string) => (isEventKind(kind) ? t(`retention.event.${kind}`) : kind)

  return (
    <Section id="retention" title={t('retention.title')} description={t('retention.body')}>
      <IndexCard tab={t('retention.tab')} className="flex flex-col gap-6" data-testid="retention-panel">
        <div className="flex flex-col gap-3">
          <p className="flex items-start gap-2 text-card text-ink" data-testid="retain-until">
            <Archive aria-hidden size={20} strokeWidth={1.75} className="mt-1 shrink-0" />
            {view.retainUntil === null ? t('retention.keepNoDate') : t('retention.keepUntil', { date: formatDate(view.retainUntil) })}
          </p>
          {view.basis === null ? (
            <p className="max-w-reading text-body text-ink-2">{t('retention.noDateBody')}</p>
          ) : (
            <p className="max-w-reading text-body text-ink-2">{t('retention.basis', { event: eventLabel(view.basis.kind), date: formatDate(view.basis.occurredOn) })}</p>
          )}
          <SourceCite t={t} source={view.source} />
          {live !== null ? <StatusPill status="hold" label={t('retention.holdLive')} className="self-start" /> : null}
          <p className="max-w-reading text-label font-normal text-ink-2" data-testid="purge-off">
            {t('retention.purgeOff')}
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-label text-ink">{t('retention.events')}</h3>
          {view.events.length === 0 ? (
            <p className="text-body text-ink-2">{t('retention.noEvents')}</p>
          ) : (
            <Facts items={view.events.map((event) => [formatDate(event.occurredOn), eventLabel(event.kind)] as const)} />
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h3 className="text-label text-ink">{t('retention.holds')}</h3>
            <p className="max-w-reading text-label font-normal text-ink-2">{t('retention.officerOnly')}</p>
          </div>
          {view.holds.length === 0 ? (
            <p className="text-body text-ink-2">{t('retention.noHolds')}</p>
          ) : (
            <ul className="flex flex-col" data-testid="legal-holds">
              {view.holds.map((hold) => (
                <li key={hold.id} className="flex flex-col gap-3 border-t border-line py-4 last:border-b" data-released={hold.releasedAt !== null}>
                  <div className="flex flex-col gap-1">
                    <span className="flex items-center gap-2 text-body text-ink">
                      <Lock aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
                      {hold.releasedAt === null ? t('retention.holdLive') : t('retention.holdReleased')}
                    </span>
                    <span className="max-w-reading text-body break-words text-ink-2">{hold.reason}</span>
                    <span className="text-caption font-normal text-ink-2">{t('retention.holdPlaced', { name: actorName(t, hold.placedBy), date: formatDateTime(hold.placedAt) })}</span>
                    {hold.releasedAt !== null ? (
                      <span className="text-caption font-normal text-ink-2">
                        {t('retention.holdReleasedBy', { name: hold.releasedBy === null ? t('actor.person_unnamed') : actorName(t, hold.releasedBy), date: formatDateTime(hold.releasedAt), reason: hold.releaseReason ?? '' })}
                      </span>
                    ) : null}
                  </div>
                  {hold.releasedAt === null && view.canManageHolds && release !== undefined ? (
                    <OfficerForm
                      action={release.bind(null, subjectType, subjectId, hold.id)}
                      fields={[{ kind: 'textarea', name: 'reason', label: t('retention.release.reason'), required: t('retention.release.reasonRequired') }]}
                      submit={t('retention.release.submit')}
                      submitting={t('retention.release.submitting')}
                      done={t('retention.release.done')}
                      errors={errors}
                      buttonVariant="secondary"
                      testId="release-legal-hold"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {live === null && view.canManageHolds && place !== undefined ? (
            <OfficerForm
              action={place.bind(null, subjectType, subjectId)}
              fields={[{ kind: 'textarea', name: 'reason', label: t('retention.place.reason'), hint: t('retention.place.reasonHint'), required: t('retention.place.reasonRequired') }]}
              card={{ title: t('retention.place.open') }}
              submit={t('retention.place.submit')}
              submitting={t('retention.place.submitting')}
              done={t('retention.place.done')}
              errors={errors}
              testId="place-legal-hold"
            />
          ) : null}
        </div>
      </IndexCard>
    </Section>
  )
}
