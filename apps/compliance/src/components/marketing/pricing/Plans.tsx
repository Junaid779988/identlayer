/**
 * The pricing page's parts (docs/site/DIRECTION.md, section 10.7).
 *
 * Plans come from src/config/plans.ts and nothing else. A null price, seat
 * count or check count is shown in words ("Talk to us for pricing", "Not set
 * yet"); a set one is formatted in code. No amount is written here.
 *
 * What each plan includes is a statement about the product, kept in
 * INCLUDES below, keyed by plan id. A plan the table does not know shows
 * nothing as included, rather than a guess.
 */
import { cx, IndexTab } from '@identlayer/ui'
import { Check, Minus, Plus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import type { CSSProperties } from 'react'
import { PLANS } from '@/config/plans'
import { formatAmount, formatNumber } from '@/i18n/format'
import { Reveal } from '../motion/Reveal'
import { Section } from '../site/parts'

type Row = 'checks' | 'risk' | 'reports' | 'record' | 'files'
type PlanId = (typeof PLANS)[number]['id']

const INCLUDES: Partial<Record<PlanId, readonly Row[]>> = {
  brokerage: ['checks', 'risk', 'reports', 'record'],
  brokerage_managed: ['checks', 'risk', 'reports', 'record'],
  developer: ['files'],
}

const ROWS_BEFORE: readonly Row[] = ['checks', 'risk']
const ROWS_AFTER: readonly Row[] = ['reports', 'record', 'files']

async function planWords() {
  const t = await getTranslations('marketing.pricingPage')
  const b = await getTranslations('billing')
  const c = await getTranslations('common')
  const price = (amount: number | null) => {
    const formatted = formatAmount(amount)
    return formatted === null ? t('plans.talk') : t('plans.perMonth', { price: c('money.aed', { amount: formatted }) })
  }
  const count = (value: number | null) => (value === null ? t('plans.notSet') : formatNumber(value))
  return { t, b, price, count }
}

export async function PlanCards() {
  const { t, b, price, count } = await planWords()
  return (
    <Section labelledBy="plans-title" tone="mist" className="mk-pp-plans">
      <Reveal className="mk-center">
        <h2 id="plans-title" className="mk-h2">
          {t('plans.title')}
        </h2>
        <p className="mk-lead">{t('plans.lead')}</p>
      </Reveal>
      <ul className="mk-pp-cards" data-testid="pricing-plans">
        {PLANS.map((plan, index) => (
          <Reveal as="li" key={plan.id} step={Math.min(3, index + 1) as 1 | 2 | 3} className="mk-pp-card">
            <span className="mk-card-tab mk-rv-tab">
              <IndexTab>{t('plans.tab')}</IndexTab>
            </span>
            <div className="mk-pp-face">
              <h3 className="mk-pp-name">{b(`plans.${plan.nameKey}`)}</h3>
              <p className="mk-pp-for">{t(`plans.for.${plan.nameKey}`)}</p>
              <p className="mk-pp-price">{price(plan.monthlyPriceAed)}</p>
              <dl className="mk-pp-facts">
                <div>
                  <dt>{t('plans.seats')}</dt>
                  <dd>{count(plan.seatsIncluded)}</dd>
                </div>
                <div>
                  <dt>{t('plans.checks')}</dt>
                  <dd>{count(plan.verificationsIncluded)}</dd>
                </div>
              </dl>
              {plan.managedService ? <p className="mk-pp-managed">{t('plans.managed')}</p> : null}
            </div>
          </Reveal>
        ))}
      </ul>
    </Section>
  )
}

function Mark({ on, yes, no }: { on: boolean; yes: string; no: string }) {
  return on ? (
    <span className="mk-pp-yes">
      <Check aria-hidden size={20} strokeWidth={2} />
      <span className="sr-only">{yes}</span>
    </span>
  ) : (
    <span className="mk-pp-no">
      <Minus aria-hidden size={18} strokeWidth={1.75} />
      <span className="sr-only">{no}</span>
    </span>
  )
}

export async function Compare() {
  const { t, b, price, count } = await planWords()
  const yes = t('compare.included')
  const no = t('compare.notIncluded')
  const names = PLANS.map((plan) => b(`plans.${plan.nameKey}`))

  const markRow = (row: Row) => (
    <tr key={row}>
      <th scope="row">{t(`compare.rows.${row}`)}</th>
      {PLANS.map((plan, index) => (
        <td key={plan.id} data-plan={names[index]}>
          <Mark on={INCLUDES[plan.id]?.includes(row) ?? false} yes={yes} no={no} />
        </td>
      ))}
    </tr>
  )
  const textRow = (key: string, cell: (plan: (typeof PLANS)[number]) => string, className?: string) => (
    <tr key={key} className={className}>
      <th scope="row">{t(`compare.rows.${key as 'decides' | 'seats' | 'price'}`)}</th>
      {PLANS.map((plan, index) => (
        <td key={plan.id} data-plan={names[index]}>
          <span className="mk-pp-cell-text">{cell(plan)}</span>
        </td>
      ))}
    </tr>
  )

  return (
    <Section labelledBy="compare-title" className="mk-pp-compare">
      <Reveal>
        <h2 id="compare-title" className="mk-h2">
          {t('compare.title')}
        </h2>
      </Reveal>
      <Reveal step={1} className="mk-pp-table-wrap">
        <table className="mk-pp-table" data-testid="pricing-compare">
          <caption className="sr-only">{t('compare.caption')}</caption>
          <thead>
            <tr>
              <td />
              {names.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS_BEFORE.map(markRow)}
            {textRow('decides', (plan) => t(`compare.decides.${plan.nameKey}`))}
            {ROWS_AFTER.map(markRow)}
            {textRow('seats', (plan) => count(plan.seatsIncluded), 'mk-pp-tr-gap')}
            {textRow('price', (plan) => price(plan.monthlyPriceAed), 'mk-pp-tr-price')}
          </tbody>
        </table>
      </Reveal>
    </Section>
  )
}

/** What you would pay for, what we need to know, what you get back: three cards joined by a line that draws. */
export async function HowPricing() {
  const t = await getTranslations('marketing.pricingPage.how')
  const steps = (['payFor', 'weNeed', 'youGet'] as const).map((key) => ({ key, title: t(`${key}.title`), body: t(`${key}.body`) }))
  return (
    <Section labelledBy="how-pricing-title" tone="mist" className="mk-pp-how">
      <Reveal>
        <h2 id="how-pricing-title" className="mk-h2">
          {t('title')}
        </h2>
      </Reveal>
      <Reveal as="ol" step={1} className="mk-pp-flow">
        {steps.map((step, index) => (
          <li key={step.key} className={cx('mk-pp-step', index === steps.length - 1 && 'is-last')} style={{ '--i': index } as CSSProperties}>
            <span className="mk-pp-step-n" aria-hidden>
              {index + 1}
            </span>
            <h3 className="mk-pp-step-title">{step.title}</h3>
            <p className="mk-pp-step-body">{step.body}</p>
          </li>
        ))}
      </Reveal>
    </Section>
  )
}

export async function Questions() {
  const t = await getTranslations('marketing.pricingPage.faq')
  const keys = ['why', 'charged', 'payFor', 'compliant', 'managed', 'who'] as const
  return (
    <Section labelledBy="faq-title" className="mk-pp-faq">
      <div className="mk-pp-faq-grid">
        <Reveal>
          <h2 id="faq-title" className="mk-h2">
            {t('title')}
          </h2>
        </Reveal>
        <Reveal step={1} className="mk-pp-qs">
          {keys.map((key, index) => (
            <details key={key} name="pricing-faq" className="mk-pp-q" open={index === 0}>
              <summary>
                <span>{t(`items.${key}.q`)}</span>
                <Plus aria-hidden size={20} strokeWidth={1.75} className="mk-pp-q-icon" />
              </summary>
              <p>{t(`items.${key}.a`)}</p>
            </details>
          ))}
        </Reveal>
      </div>
    </Section>
  )
}
