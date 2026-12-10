import { IndexCard, Link, PageHeader, StatusPill } from '@identlayer/ui'
import { CreditCard, Info } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { ActionButton } from '@/components/account/ActionButton'
import type { AccountErrorWords } from '@/components/account/AccountForm'
import { Note } from '@/components/account/parts'
import { NotForYou } from '@/components/shell/NotForYou'
import { formatAmount, formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { requireRole } from '@/server/session'
import { billingOverview } from '@/server/usecases'
import { cancelCheckoutAction, openPortalAction, startCheckoutAction } from './actions'

export const dynamic = 'force-dynamic'

/** The period runs to the start of next month, exclusive. People read the last day that counts. */
const lastDayOf = (exclusiveEnd: string): string => new Date(Date.parse(exclusiveEnd) - 86_400_000).toISOString()

const INVOICE_STATUS = { paid: 'cleared', open: 'hold', void: 'declined', uncollectible: 'declined' } as const

/** Stripe's subscription statuses (`Subscription.Status` in the stripe package's types), as a pill. */
const SUBSCRIPTION_STATUS = {
  active: 'cleared',
  trialing: 'cleared',
  past_due: 'hold',
  incomplete: 'progress',
  paused: 'hold',
  canceled: 'declined',
  incomplete_expired: 'declined',
  unpaid: 'declined',
} as const
type KnownStatus = keyof typeof SUBSCRIPTION_STATUS
const isKnownStatus = (status: string): status is KnownStatus => Object.hasOwn(SUBSCRIPTION_STATUS, status)

export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const gate = await requireRole('billing')
  if (!gate.ok) return gate.reason === 'signed_out' ? null : <NotForYou surface="billing" user={gate.user} reason={gate.reason} embedded />
  const page = await getPageContext('billing')
  if (page === null) return null
  const view = await billingOverview(page.ctx)
  const checkoutDone = (await searchParams)['checkout'] === 'done'
  const subscription = view.subscription
  const subscriptionStatus = subscription === null ? null : isKnownStatus(subscription.status) ? subscription.status : null
  const t = await getTranslations('billing')
  const c = await getTranslations('common')
  const errors: AccountErrorWords = {
    invalid_input: t('errors.invalid_input'),
    not_permitted: t('errors.not_permitted'),
    not_found: t('errors.not_found'),
    blocked: t('errors.blocked'),
    conflict: t('errors.conflict'),
    not_configured: t('errors.not_configured'),
    error: t('errors.error'),
  }
  const current = view.plans.find((plan) => plan.id === view.currentPlanId) ?? null
  const priceText = (value: number | null) => {
    const amount = formatAmount(value)
    return amount === null ? c('money.notSet') : t('home.perMonth', { price: c('money.aed', { amount }) })
  }

  return (
      <div className="flex flex-col gap-12">
        <PageHeader title={t('home.title')} subtitle={t('home.subtitle')} />

        {view.gateway === 'not_configured' ? (
          <Note icon={<Info size={20} strokeWidth={1.75} />} testId="billing-demo">
            <span className="flex flex-col gap-1">
              <span className="text-label text-ink">{t('demo.title')}</span>
              <span>{t('demo.body')}</span>
            </span>
          </Note>
        ) : null}

        {checkoutDone && !(subscription?.live ?? false) ? (
          <Note icon={<Info size={20} strokeWidth={1.75} />} testId="checkout-done">
            <span>{t('home.checkoutDone')}</span>
          </Note>
        ) : null}

        <div className="grid gap-6 md:grid-cols-12">
          <div className="flex flex-col gap-3 rounded-summary bg-cobalt-50 p-8 md:col-span-6" data-testid="current-plan">
            <p className="text-label text-ink-2">{t('home.current')}</p>
            {current === null ? (
              <>
                <p className="text-section text-ink">{t('home.noPlan')}</p>
                <p className="text-body text-ink-2">{t('home.noPlanNote')}</p>
              </>
            ) : (
              <>
                <p className="text-section text-ink">{t(`plans.${current.nameKey}`)}</p>
                <p className="text-body text-ink-2 tabular-nums" data-price={current.monthlyPriceAed === null ? 'not-set' : 'set'}>
                  {priceText(current.monthlyPriceAed)}
                </p>
              </>
            )}
            {subscription !== null ? (
              <div className="flex flex-col items-start gap-2" data-testid="subscription" data-status={subscription.status}>
                <StatusPill
                  size="sm"
                  status={subscriptionStatus === null ? 'hold' : SUBSCRIPTION_STATUS[subscriptionStatus]}
                  label={t(`subscription.status.${subscriptionStatus ?? 'other'}`)}
                />
                <p className="text-body text-ink-2 tabular-nums" data-testid="seats">
                  {subscription.seats.limit === null
                    ? t('home.seatsNoLimit', { used: plural(subscription.seats.used).n })
                    : t('home.seatsUsed', { used: plural(subscription.seats.used).n, limit: plural(subscription.seats.limit).n })}
                </p>
                {subscription.periodEnd !== null && subscription.live ? <p className="text-body text-ink-2 tabular-nums">{t('home.periodEnds', { date: formatDate(lastDayOf(subscription.periodEnd)) })}</p> : null}
                {subscription.managedService && subscription.live ? (
                  <p className="text-body text-ink-2" data-testid="managed-service">
                    {t('home.managedOn')}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
          <dl className="grid grid-cols-2 gap-6 rounded-index border border-line bg-canvas p-7 md:col-span-6" data-testid="usage">
            <div className="flex flex-col gap-1">
              <dt className="text-label text-ink-2">{t('home.usageVerifications')}</dt>
              <dd className="text-section text-ink tabular-nums">{plural(view.usage.verifications).n}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-label text-ink-2">{t('home.usageScreenings')}</dt>
              <dd className="text-section text-ink tabular-nums">{plural(view.usage.screenings).n}</dd>
            </div>
            <p className="col-span-2 text-caption text-ink-2 tabular-nums">
              {t('home.usagePeriod', { from: formatDate(view.usage.period.from), to: formatDate(lastDayOf(view.usage.period.to)) })}
              {'. '}
              {t('home.usageIncluded', { count: view.usage.verificationsIncluded === null ? t('home.notSetShort') : plural(view.usage.verificationsIncluded).n })}
            </p>
            {view.usage.overageReported > 0 ? (
              <p className="col-span-2 text-caption text-ink-2 tabular-nums" data-testid="overage">
                {t('home.overageReported', { count: plural(view.usage.overageReported).n })}
              </p>
            ) : null}
          </dl>
        </div>

        <section className="flex flex-col gap-4" aria-labelledby="plans-title">
          <div className="flex flex-col gap-1">
            <h2 id="plans-title" className="text-card text-ink">
              {t('home.plansTitle')}
            </h2>
            <p className="text-body text-ink-2">{view.gateway === 'stripe' ? t('home.plansBodyLive') : t('home.plansBody')}</p>
          </div>
          {view.pendingCheckout !== null ? (
            <div className="flex flex-col gap-3 rounded-index border border-line bg-canvas p-6 md:p-7" data-testid="pending-checkout">
              <StatusPill size="sm" status="progress" label={t('home.pendingCheckout.label')} className="self-start" />
              <p className="max-w-reading text-body text-ink-2">
                {t('home.pendingCheckout.body', {
                  plan: (() => {
                    const pending = view.plans.find((plan) => plan.id === view.pendingCheckout?.planId)
                    return pending === undefined ? t('home.pendingCheckout.otherPlan') : t(`plans.${pending.nameKey}`)
                  })(),
                  date: formatDate(view.pendingCheckout.openedAt),
                })}
              </p>
              <div>
                <ActionButton action={cancelCheckoutAction} label={t('home.pendingCheckout.cancel')} working={t('home.pendingCheckout.cancelling')} done={t('home.pendingCheckout.cancelled')} errors={errors} variant="secondary" testId="cancel-checkout" />
              </div>
            </div>
          ) : null}
          <ul className="grid gap-6 md:grid-cols-2" data-testid="plans">
            {view.plans.map((plan) => {
              const isCurrent = plan.id === view.currentPlanId
              return (
                <li key={plan.id}>
                  <IndexCard tab={t('home.tab')} wrapperClassName="flex h-full flex-col" className="flex flex-1 flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="text-card text-ink">{t(`plans.${plan.nameKey}`)}</h3>
                      {isCurrent ? <StatusPill size="sm" status="cleared" label={t('home.currentBadge')} /> : null}
                    </div>
                    <p className="text-section text-ink tabular-nums" data-price={plan.monthlyPriceAed === null ? 'not-set' : 'set'}>
                      {priceText(plan.monthlyPriceAed)}
                    </p>
                    <ul className="flex flex-col gap-1 text-body text-ink-2">
                      <li>{t('home.seats', { seats: plan.seatsIncluded === null ? t('home.notSetShort') : plural(plan.seatsIncluded).n })}</li>
                      <li>{t('home.verifications', { count: plan.verificationsIncluded === null ? t('home.notSetShort') : plural(plan.verificationsIncluded).n })}</li>
                      {plan.managedService ? <li>{t('home.managed')}</li> : null}
                    </ul>
                    {view.gateway === 'stripe' && !plan.checkoutReady ? <p className="text-caption text-ink-2">{t('home.planCheckoutClosed')}</p> : null}
                    <div className="mt-auto">
                      {subscription?.live ?? false ? (
                        <p className="text-body text-ink-2">{t('home.changeInPortal')}</p>
                      ) : (
                        <ActionButton action={startCheckoutAction.bind(null, plan.id)} label={t('home.choose')} working={t('home.choosing')} errors={errors} variant="secondary" testId={`checkout-${plan.id}`} />
                      )}
                    </div>
                  </IndexCard>
                </li>
              )
            })}
          </ul>
          {!view.checkoutOpen ? <p className="text-body text-ink-2">{t('home.checkoutClosed')}</p> : null}
        </section>

        <section className="grid gap-6 md:grid-cols-12">
          <div className="flex flex-col gap-4 md:col-span-5">
            <h2 className="text-card text-ink">{t('portal.title')}</h2>
            <p className="text-body text-ink-2">{t('portal.body')}</p>
            {/* Shown only with payments connected and a Stripe customer on record: anywhere else it could only fail. */}
            {view.portalOpen ? (
              <ActionButton action={openPortalAction} label={t('portal.open')} working={t('portal.opening')} errors={errors} variant="secondary" icon={<CreditCard aria-hidden size={20} strokeWidth={1.75} />} testId="open-portal" />
            ) : (
              <p className="text-body text-ink-2" data-testid="portal-closed">
                {view.gateway === 'stripe' ? t('errors.noCustomer') : t('portal.notConnected')}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-4 md:col-span-7" data-testid="invoices">
            <h2 className="text-card text-ink">{t('invoices.title')}</h2>
            {view.invoices.length === 0 ? (
              <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2">{t('invoices.empty')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line rounded-index border border-line">
                {view.invoices.map((invoice) => {
                  const amount = formatAmount(invoice.amountAed)
                  return (
                    <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <span className="flex flex-col gap-1">
                        <span className="text-label text-ink tabular-nums">{amount === null ? c('money.notSet') : c('money.aed', { amount })}</span>
                        <span className="text-caption text-ink-2">{t('invoices.issued', { date: formatDate(invoice.issuedOn) })}</span>
                      </span>
                      <span className="flex items-center gap-3">
                        <StatusPill size="sm" status={INVOICE_STATUS[invoice.status]} label={t(`invoices.status.${invoice.status}`)} />
                        {invoice.url !== null ? (
                          <Link href={invoice.url} rel="noreferrer">
                            {t('invoices.view')}
                          </Link>
                        ) : null}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
  )
}
