/**
 * The buyer's phone, for "How it works" step 1.
 *
 * It shows only what a buyer sees: who is asking, what is needed and why.
 * Nothing about screening, risk, decisions or reports ever appears here.
 */
import { Button, cx } from '@identlayer/ui'
import { Camera } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { DEMO } from './demo'
import { bind, Graphic, type GraphicProps } from './parts'

export async function PhoneView({ className, ...graphic }: GraphicProps) {
  const t = await getTranslations('marketing')
  const steps = [t('graphics.phone.identity'), t('graphics.phone.company'), t('graphics.phone.funds'), t('graphics.phone.review')]
  const rise = (index: number) => bind(`i${index}`, { '--rise': '10px' })
  return (
    <Graphic name="phone" label={t('graphics.phone.alt')} className={cx('mk-arrive mk-phone', className)} {...graphic}>
      <div className="flex h-full flex-col rounded-summary border border-line bg-canvas p-5 text-start text-ink">
        <div className="mk-rise flex items-center justify-between" style={rise(0)}>
          <span className="text-label">{DEMO.brokerage}</span>
          <span className="text-caption font-normal text-ink-2">{t('graphics.phone.step')}</span>
        </div>
        <ol className="mk-rise mt-3 grid grid-cols-4 gap-1.5" style={rise(0)}>
          {steps.map((step, index) => (
            <li key={step} className="grid gap-1.5">
              <i className={cx('block h-1 rounded-full', index === 0 ? 'bg-cobalt-500' : 'bg-line')} />
              <span className={cx('text-caption', index === 0 ? 'text-ink' : 'font-normal text-ink-3')}>{step}</span>
            </li>
          ))}
        </ol>
        <h3 className="mk-rise mt-8 text-section text-ink" style={rise(1)}>
          {t('graphics.phone.title')}
        </h3>
        <p className="mk-rise mt-2 text-label font-normal text-ink-2" style={rise(2)}>
          {t('graphics.phone.why')}
        </p>
        <div className="mk-rise mt-6 flex flex-col items-center gap-2 rounded-evidence border border-dashed border-ink-3 px-4 py-6 text-center" style={rise(3)}>
          <Camera size={20} strokeWidth={1.75} className="text-ink-2" />
          <span className="text-label">{t('graphics.phone.upload')}</span>
          <span className="text-caption font-normal text-ink-2">{t('graphics.phone.uploadHint')}</span>
        </div>
        <span className="mk-rise mt-auto inline-flex pt-6" style={rise(4)}>
          <Button asChild size="lg" fullWidth>
            <span>{t('graphics.phone.start')}</span>
          </Button>
        </span>
      </div>
    </Graphic>
  )
}
