/**
 * The deal and the cards that sit with it: its payments, each party as a
 * small file, and the recorded outcome.
 *
 * DealCard and PaymentsCard are what an agent and an officer both see.
 * OutcomeCard states a decision, so it belongs in an officer's view.
 */
import { cx, StatusPill } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { DEMO } from './demo'
import { Aed, FileCard, Graphic, type GraphicProps } from './parts'

/** Graphic: the deal. `parties` lists buyer, seller and agent under it; `status` shows the cleared pill at the trailing side. */
export async function DealCard({ parties = true, status = false, className, ...graphic }: GraphicProps & { parties?: boolean; status?: boolean }) {
  const t = await getTranslations('marketing')
  const rows = [
    { label: t('graphics.deal.buyer'), value: DEMO.buyer },
    { label: t('graphics.deal.seller'), value: DEMO.seller },
    { label: t('graphics.deal.agent'), value: DEMO.agent },
  ]
  return (
    <Graphic name="deal" label={t('graphics.deal.alt', { property: DEMO.property })} className={cx('mk-arrive', className)} {...graphic}>
      <FileCard tab={t('graphics.deal.tab')} sector="lagoon" faceClassName="px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-body font-semibold text-ink">{DEMO.property}</h3>
            <p className="mt-0.5 text-caption text-ink-2">
              {t('graphics.deal.kind')}, <Aed amount={DEMO.price} />
            </p>
          </div>
          {status ? <StatusPill status="cleared" size="sm" label={t('graphics.deal.cleared')} /> : null}
        </div>
        {parties ? (
          <ul className="mk-deal-parties mt-3 grid gap-0.5">
            {rows.map((row) => (
              <li key={row.label} className="flex justify-between text-caption leading-5">
                <span className="font-normal text-ink-2">{row.label}</span>
                <span>{row.value}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </FileCard>
    </Graphic>
  )
}

/** Graphic: the payments on the deal. `--sel` picks out the cash row and outlines the card: this payment is the cause of a report. */
export async function PaymentsCard({ className, ...graphic }: GraphicProps) {
  const t = await getTranslations('marketing')
  return (
    <Graphic name="payments" label={t('graphics.payments.alt')} className={cx('mk-arrive mk-pay', className)} {...graphic}>
      <FileCard tab={t('graphics.payments.tab')} sector="lagoon" faceClassName="grid content-center gap-2 px-5 py-4">
        <div className="flex items-baseline justify-between text-label">
          <span>{t('graphics.payments.bank')}</span>
          <Aed amount={DEMO.bank} />
        </div>
        <div className="mk-cash relative flex items-baseline justify-between text-label">
          <span className="relative">{t('graphics.payments.cash')}</span>
          <Aed amount={DEMO.cash} className="relative" />
        </div>
      </FileCard>
      <i className="mk-pay-outline" />
    </Graphic>
  )
}

/** A party as a small file: who they are, where their checks stand, and their status. Used in the journey. */
export async function PartyCard({ role, className }: { role: 'buyer' | 'seller'; className?: string }) {
  const t = await getTranslations('marketing')
  const buyer = role === 'buyer'
  return (
    <FileCard tab={buyer ? t('graphics.deal.buyer') : t('graphics.deal.seller')} sector="lagoon" className={className} faceClassName="flex h-full flex-col p-4 lg:px-6 lg:py-5">
      <h3 className="text-label font-semibold text-ink lg:text-body">{buyer ? DEMO.buyer : DEMO.seller}</h3>
      <p className="mt-0.5 text-caption font-normal text-ink-2 lg:text-label">{buyer ? t('graphics.deal.buyerChecks') : t('graphics.deal.sellerChecks')}</p>
      <StatusPill status="cleared" size="sm" label={t('graphics.deal.cleared')} className="mt-auto self-start" />
    </FileCard>
  )
}

/** The recorded outcome of the deal, with who decided and when. Officer's view. */
export async function OutcomeCard({ className }: { className?: string }) {
  const t = await getTranslations('marketing')
  return (
    <div className={cx('flex h-full flex-col justify-center rounded-index bg-cleared-50 p-4 text-cleared-700 md:rounded-summary md:px-7 md:py-6', className)}>
      <p className="text-caption md:text-label">{t('graphics.deal.decided')}</p>
      <p className="mt-0.5 text-body font-semibold md:text-card">{t('graphics.deal.outcome')}</p>
      <p className="mt-1.5 text-caption">{t('graphics.deal.by', { name: DEMO.officer, time: DEMO.decidedAt })}</p>
    </div>
  )
}
