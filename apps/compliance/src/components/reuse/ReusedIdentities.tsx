import { ICON_SIZE, EmptyState, IndexCard, Link, OverlapIllustration, StatusPill, SummaryCard } from '@identlayer/ui'
import { BadgeCheck, CircleCheck, CircleDot, Info } from 'lucide-react'
import type { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import NextLink from 'next/link'
import { OfficerForm, type FormValues } from '@/components/console/OfficerForm'
import { dealTitle, Facts, formErrors, RatingTag, Tag, type CommonT, type ConsoleT } from '@/components/console/parts'
import { formatDate, formatNumber, plural } from '@/i18n/format'
import type { ActionResult } from '@/server/action-result'
import type { ReusedIdentitiesView, ReusedIdentityItem } from '@/server/usecases'

export type ReuseT = Awaited<ReturnType<typeof getTranslations<'reuse'>>>

type Bound = (values: FormValues) => Promise<ActionResult<unknown>>

export interface ReusedIdentitiesProps {
  view: ReusedIdentitiesView
  t: ReuseT
  ct: ConsoleT
  c: CommonT
  /** Where the officer decides on the deal: the console's or the desk's decision page. */
  decisionHref: (dealId: string) => string
  screenAction: (partyId: string) => Bound
  assessAction: (partyId: string, dealId: string | null) => Bound
  /** Wraps the list of cards, for the console's dense switch (the cards, or a table of the same items). */
  renderList?: (cards: ReactNode) => ReactNode
}

const RATINGS = ['low', 'medium', 'high'] as const
export const asRating = (value: string | null) => ((RATINGS as readonly string[]).includes(value ?? '') ? (value as (typeof RATINGS)[number]) : null)

/**
 * The receiving officer's view of identities that came through a share (M10).
 * Each card says the identity was reused and when it passed, then shows only
 * this brokerage's own work on the party and what is still to do. Screening,
 * the risk assessment and the decision are never carried over: the officer
 * does them here.
 */
export function ReusedIdentities({ view, t, ct, c, decisionHref, screenAction, assessAction, renderList = (cards) => cards }: ReusedIdentitiesProps) {
  const toDecide = view.items.filter((item) => item.outstanding.includes('decision')).length
  const stopped = view.items.filter((item) => item.withdrawnAt !== null).length

  return (
    <div className="flex flex-col gap-12" data-testid="reused-identities" data-flag={view.flagOn ? 'on' : 'off'}>
      {/* 6 + 3 + 3 of twelve columns (brief 6.5), once there is something to count. An empty page shows its empty state alone. */}
      {view.items.length > 0 ? (
        <div className="grid gap-6 md:grid-cols-12">
          <SummaryCard className="md:col-span-6" tone="lagoon" label={t('officer.title')} figure={formatNumber(view.items.length)} note={t('officer.intro')} data-testid="reused-count" />
          <SummaryCard className="md:col-span-3" tone={toDecide > 0 ? 'hold' : 'cleared'} label={t('officer.countToDecide')} figure={formatNumber(toDecide)} data-testid="reused-to-decide" />
          <SummaryCard className="md:col-span-3" tone="cobalt" label={t('officer.countStopped')} figure={formatNumber(stopped)} note={t('officer.countStoppedNote')} />
        </div>
      ) : null}

      {!view.flagOn ? (
        <p className="flex max-w-reading items-start gap-3 rounded-floating bg-mist p-4 text-label font-normal text-ink-2" data-testid="reuse-flag-off">
          <Info aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0" />
          {t('officer.flagOff')}
        </p>
      ) : null}

      {view.items.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration sector="lagoon" />} message={t('officer.empty')} />
      ) : (
        renderList(
          <ul className="flex flex-col gap-6" data-testid="reused-list">
            {view.items.map((item) => (
              <li key={item.partyId} data-testid="reused-item" data-party={item.name}>
                <ReusedCard item={item} mayPrepare={view.mayPrepare} t={t} ct={ct} c={c} decisionHref={decisionHref} screenAction={screenAction} assessAction={assessAction} />
              </li>
            ))}
          </ul>,
        )
      )}
    </div>
  )
}

function ReusedCard({ item, mayPrepare, t, ct, c, decisionHref, screenAction, assessAction }: { item: ReusedIdentityItem; mayPrepare: boolean } & Omit<ReusedIdentitiesProps, 'view' | 'renderList'>) {
  const errors = formErrors(ct)
  const own: Array<readonly [string, ReactNode]> = [
    [t('officer.labelScreening'), item.own.screenedAt === null ? t('officer.notScreened') : t('officer.screenedOn', { date: formatDate(item.own.screenedAt) })],
    [t('officer.labelRisk'), item.own.rating === null ? t('officer.notRated') : <RatingTag t={ct} rating={asRating(item.own.rating)} />],
    [t('officer.labelMatches'), item.own.openMatches > 0 ? t('officer.openMatches', plural(item.own.openMatches)) : t('officer.noMatches')],
    [t('officer.labelDecision'), item.own.decision === null ? t('officer.notDecided') : t('officer.decided')],
  ]
  return (
    <IndexCard tab={t('officer.reused')} sector="lagoon" className="flex flex-col gap-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-card text-ink">{item.name}</h2>
          <p className="text-body text-ink-2">{item.deal === null ? t('officer.noDeal') : dealTitle(ct, c, item.deal)}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3 md:justify-end">
          <StatusPill size="sm" status="cleared" label={t('officer.identityPassed')} />
          {item.simulated ? <Tag icon={<BadgeCheck aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>{t('officer.simulated')}</Tag> : null}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <p className="text-body text-ink" data-testid="reused-source-date">
          {t('officer.passedOn', { date: formatDate(item.sourceVerifiedAt) })}
        </p>
        <p className="max-w-reading text-label font-normal text-ink-2">{t('officer.source')}</p>
        <Facts
          items={[
            [t('officer.labelReceived'), formatDate(item.receivedAt)],
            [
              t('officer.factShare'),
              <span key="share" className="font-mono text-label">
                {item.shareReference}
              </span>,
            ],
            [
              t('officer.factConsent'),
              <span key="consent" className="font-mono text-label">
                {item.consentVersion}
              </span>,
            ],
            [t('officer.factDocuments'), t('officer.documents', plural(item.documents))],
            [
              t('officer.factSharing'),
              item.withdrawnAt === null
                ? t('officer.sharingOpen')
                : t('officer.sharingStopped', {
                    date: formatDate(item.withdrawnAt),
                  }),
            ],
          ]}
        />
      </div>

      <div className="grid gap-8 border-t border-line pt-6 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <h3 className="text-label text-ink">{t('officer.ownTitle')}</h3>
          <Facts items={own} />
        </div>

        <div className="flex flex-col gap-4" data-testid="reused-outstanding">
          <h3 className="text-label text-ink">{t('officer.outstandingTitle')}</h3>
          {item.outstanding.length === 0 ? (
            <StatusPill size="sm" status="cleared" label={t('officer.nothingOutstanding')} className="self-start" />
          ) : (
            <ul className="flex flex-col gap-2">
              {item.outstanding.map((step) => (
                <li key={step} className="flex items-center gap-2 text-body text-ink" data-step={step}>
                  <CircleDot aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-hold-700" />
                  {t(`officer.outstanding.${step}`)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid gap-8 border-t border-line pt-6 md:grid-cols-2">
        <OfficerForm
          action={screenAction(item.partyId)}
          fields={[]}
          submit={t('officer.screen')}
          submitting={t('officer.screening')}
          done={t('officer.screened')}
          errors={errors}
          buttonVariant="secondary"
          testId="reused-screen"
        />
        {mayPrepare ? (
          <OfficerForm
            action={assessAction(item.partyId, item.deal?.dealId ?? null)}
            fields={[
              {
                kind: 'radio',
                name: 'channel',
                label: t('officer.channel'),
                required: t('officer.channelNeeded'),
                options: [
                  { value: 'face_to_face', label: t('officer.channelFace') },
                  {
                    value: 'non_face_to_face',
                    label: t('officer.channelRemote'),
                  },
                ],
              },
            ]}
            submit={t('officer.assess')}
            submitting={t('officer.assessing')}
            done={t('officer.assessed')}
            errors={errors}
            buttonVariant="secondary"
            testId="reused-assess"
          />
        ) : null}
      </div>

      {item.deal !== null ? (
        <Link asChild className="inline-flex items-center gap-2 self-start text-label">
          <NextLink href={decisionHref(item.deal.dealId)}>
            <CircleCheck aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
            {t('officer.openDeal')}
            <span className="sr-only">{ct('action.about', { what: item.name })}</span>
          </NextLink>
        </Link>
      ) : null}
    </IndexCard>
  )
}
