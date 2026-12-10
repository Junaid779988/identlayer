/**
 * The product at real size, drawn flat on white (DIRECTION.md, section 10.3):
 * the agent's new deal wizard at its last step, the buyer link at 390 px, and the officer's
 * decision page. The words are the product's own, copied into
 * marketing.json under `how` so this page does not move when a product
 * screen is reworded mid-build. No device frame, no browser chrome, no
 * tints. Each screen is one image with an accessible name; its parts are
 * hidden from assistive technology.
 */
import { ICON_SIZE } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { aed, DEMO } from '../graphics/demo'
import { plain } from '../site/rich'
import { formatNumber } from '@/i18n/format'

const UNIT_NUMBER = DEMO.unit.replace(/^unit /, '')

function Choice({ label, hint, on, round }: { label: string; hint?: string; on: boolean; round?: boolean }) {
  return (
    <span className={on ? 'ed-hw-choice ed-hw-choice-on' : 'ed-hw-choice'}>
      <i className={round ? 'ed-hw-radio' : 'ed-hw-box'} />
      <span>
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
    </span>
  )
}

/** The new deal wizard's four steps, in the product's order (NewDealForm.tsx, WIZARD_STEPS). */
const WIZARD = ['property', 'payment', 'parties', 'review'] as const

/**
 * Demo Agent's new deal wizard for unit 1804 (brief 6.7: the Stepper is for
 * the buyer flow and the new-deal wizard), drawn at its fourth and last step,
 * "Check and create": the stepper with the first three steps done, then the
 * property, the payment and the parties as the agent entered them, each with
 * its "Change" button, and "Create deal".
 */
export async function NewDealScreen() {
  const t = await getTranslations('marketing.how.agent')
  const review = [
    {
      step: 'property',
      rows: [
        [t('screen.type'), t('screen.sale')],
        [t('screen.emirate'), t('screen.emirateValue')],
        [t('screen.community'), DEMO.building],
        [t('screen.unit'), UNIT_NUMBER],
        [t('screen.tenure'), t('screen.freehold')],
      ],
    },
    {
      step: 'payment',
      rows: [
        [t('screen.price'), formatNumber(DEMO.price)],
        [t('screen.methods'), t('screen.methodsValue')],
      ],
    },
    {
      step: 'parties',
      rows: [[t('screen.party'), t('screen.partyValue', { buyer: DEMO.buyer })]],
    },
  ] as const
  return (
    <div className="ed-hw-screen ed-hw-deal" role="img" aria-label={plain(t, 'alt')}>
      <div aria-hidden>
        <p className="ed-hw-title">{t('screen.title')}</p>
        <p className="ed-hw-sub">{t('screen.subtitle')}</p>
        <div className="ed-hw-wiz">
          <p className="ed-hw-wiz-pos">{t('screen.position', { n: String(WIZARD.length), total: String(WIZARD.length) })}</p>
          <ol className="ed-hw-wiz-steps">
            {WIZARD.map((step) => (
              <li key={step} className={step === 'review' ? 'ed-hw-wiz-step ed-hw-wiz-now' : 'ed-hw-wiz-step ed-hw-wiz-done'}>
                <span className="ed-hw-wiz-bar" />
                <span className="ed-hw-wiz-name">
                  {step === 'review' ? null : (
                    <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M4 12l5 5L20 6" />
                    </svg>
                  )}
                  {t(`screen.steps.${step}`)}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <p className="ed-hw-gtitle ed-hw-wiz-head">{t('screen.steps.review')}</p>
        <p className="ed-hw-sub">{t('screen.reviewBody')}</p>
        {review.map((section) => (
          <div key={section.step} className="ed-hw-rv">
            <p className="ed-hw-rv-head">
              <span>{t(`screen.steps.${section.step}`)}</span>
              <span className="ed-hw-rv-change">{t(`screen.changes.${section.step}`)}</span>
            </p>
            <dl className="ed-hw-rv-rows">
              {section.rows.map(([label, value]) => (
                <div key={label} className="ed-hw-rv-row">
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
        <p className="ed-hw-actions ed-hw-actions-start">
          <span className="ed-hw-btn">{t('screen.submit')}</span>
          <span className="ed-hw-quiet">{t('screen.back')}</span>
        </p>
      </div>
    </div>
  )
}

const STEPS = [
  { key: 'consent', done: true },
  { key: 'company', done: true },
  { key: 'owners', done: true },
  { key: 'funds', done: false },
  { key: 'review', done: false },
] as const

/** The buyer link, twice at 390 px: the welcome with the steps, and the source of funds step. */
export async function BuyerScreens() {
  const t = await getTranslations('marketing.how.buyer')
  const sources = [
    { key: 'business', amount: DEMO.bank },
    { key: 'savings', amount: DEMO.cash },
  ] as const
  return (
    <div className="ed-hw-phones" role="img" aria-label={plain(t, 'alt')}>
      <div className="ed-hw-screen ed-hw-phone" aria-hidden>
        <p className="ed-hw-ph-brand">{DEMO.brokerage}</p>
        <p className="ed-hw-title">{plain(t, 'hello')}</p>
        <p className="ed-hw-ph-p">{plain(t, 'askedBy')}</p>
        <p className="ed-hw-ph-why">{t('why')}</p>
        <div className="ed-hw-ph-steps">
          <p className="ed-hw-ph-steps-head">
            <span>{t('steps')}</span>
            <span>{t('left')}</span>
          </p>
          {STEPS.map((step, index) => (
            <p key={step.key} className={step.done ? 'ed-hw-ph-step ed-hw-ph-step-done' : 'ed-hw-ph-step'}>
              <span className="ed-mono">{index + 1}</span>
              <span>{t(step.key)}</span>
              <span className="ed-hw-ph-state">
                {step.done ? (
                  <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d="M4 12l5 5L20 6" />
                  </svg>
                ) : null}
                {step.done ? t('done') : t('open')}
              </span>
            </p>
          ))}
        </div>
        <span className="ed-hw-btn ed-hw-ph-btn">{t('continue')}</span>
      </div>
      <div className="ed-hw-screen ed-hw-phone" aria-hidden>
        <p className="ed-hw-ph-brand">
          <span>{DEMO.brokerage}</span>
          <span className="ed-mono">{t('position')}</span>
        </p>
        <p className="ed-hw-title">{t('fundsTitle')}</p>
        <p className="ed-hw-ph-p">{t('fundsIntro')}</p>
        <p className="ed-hw-ph-why">{t('fundsWhy')}</p>
        <div className="ed-hw-ph-sources">
          {sources.map((source) => (
            <div key={source.key} className="ed-hw-ph-source">
              <span>{t(source.key)}</span>
              <span className="ed-mono">{t('amount', { amount: aed(source.amount) })}</span>
              <small>{t('oneDocument')}</small>
            </div>
          ))}
          <p className="ed-hw-ph-total">
            <span>{t('total')}</span>
            <span className="ed-mono">{t('amount', { amount: aed(DEMO.price) })}</span>
          </p>
        </div>
        <span className="ed-hw-btn ed-hw-ph-btn">{t('continue')}</span>
        <p className="ed-hw-ph-saved">{t('saved')}</p>
      </div>
    </div>
  )
}

/** Sara Demo's decision page: what the engine recommends against the form she records her decision on. */
export async function DecisionScreen() {
  const t = await getTranslations('marketing.how.decide')
  const options = [
    { key: 'proceed', on: true },
    { key: 'decline', on: false },
    { key: 'hold', on: false },
  ] as const
  return (
    <div className="ed-hw-screen ed-hw-dpage" role="img" aria-label={plain(t, 'alt')}>
      <div className="ed-hw-dpage-head" aria-hidden>
        <p className="ed-hw-title">{DEMO.property}</p>
        <p className="ed-hw-sub">{plain(t, 'subtitle')}</p>
      </div>
      <div className="ed-hw-dpage-left" aria-hidden>
        <p className="ed-hw-flabel">{t('recommends')}</p>
        <p className="ed-hw-rec">{t('recommendation')}</p>
        <p className="ed-hw-hint">{t('only')}</p>
        <p className="ed-hw-gtitle">{t('parties')}</p>
        {[DEMO.buyer, DEMO.seller].map((name) => (
          <div key={name} className="ed-hw-row">
            <span>{name}</span>
            <small>
              {t('nothingMissing')} {t('noEnhanced')}
            </small>
          </div>
        ))}
        <p className="ed-hw-gtitle">{t('payments')}</p>
        <div className="ed-hw-row">
          <small className="ed-num">{plain(t, 'paymentTotals')}</small>
        </div>
      </div>
      <div className="ed-hw-dpage-right" aria-hidden>
        <p className="ed-hw-gtitle">{t('formTitle')}</p>
        <p className="ed-hw-gnote">{t('formBody')}</p>
        <p className="ed-hw-flabel">{t('decision')}</p>
        <div className="ed-hw-options">
          {options.map((option) => (
            <Choice key={option.key} label={t(option.key)} hint={t(`${option.key}Hint`)} on={option.on} round />
          ))}
        </div>
        <p className="ed-hw-flabel">{t('reason')}</p>
        <p className="ed-hw-input ed-hw-area">{t('reasonValue')}</p>
        <p className="ed-hw-actions">
          <span className="ed-hw-btn">{t('submit')}</span>
        </p>
      </div>
    </div>
  )
}
