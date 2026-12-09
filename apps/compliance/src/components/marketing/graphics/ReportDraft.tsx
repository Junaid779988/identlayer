/**
 * Graphic 5: the report draft. Officer's view only.
 *
 * The only report drawn anywhere on the site is the real estate activity
 * report, which is a threshold report (cash of AED 55,000 or more). Never
 * place this graphic in an agent's or a buyer's view, and always caption the
 * view "What your compliance officer sees".
 *
 * `size="small"` is the film's version: two fields, the status and the note.
 * `size="full"` has four fields and a footer with "Review draft".
 */
import { Button, cx } from '@identlayer/ui'
import { FileText } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { DEMO } from './demo'
import { Aed, bind, FileCard, Graphic, type GraphicProps } from './parts'

function Field({ index, label, children }: { index: number; label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-caption text-ink-2">{label}</dt>
      <dd className="mk-field mt-0.5 text-label text-ink" style={bind(`v${index}`)}>
        <span>{children}</span>
      </dd>
    </div>
  )
}

export async function ReportDraft({ size = 'full', className, ...graphic }: GraphicProps & { size?: 'small' | 'full' }) {
  const t = await getTranslations('marketing')
  const full = size === 'full'
  const why = <Field index={full ? 3 : 0} label={t('graphics.report.why')}>{t('graphics.report.whyValue')}</Field>
  const cash = (
    <Field index={full ? 2 : 1} label={t('graphics.report.cash')}>
      <Aed amount={DEMO.cash} />
    </Field>
  )
  return (
    <Graphic name={full ? 'reportFull' : 'report'} label={t('graphics.report.alt')} className={cx('mk-arrive', className)} {...graphic}>
      <FileCard tab={t('graphics.report.tab')} sector="cobalt" faceClassName={full ? 'p-4 md:p-7' : 'px-5 py-4'}>
        <h3 className={cx('text-ink', full ? 'text-body font-semibold md:text-card' : 'text-body font-semibold')}>{t('graphics.report.title')}</h3>
        {full ? <p className="mt-0.5 text-caption font-normal text-ink-2 md:text-label">{t('graphics.report.sub')}</p> : null}
        {full ? (
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 md:mt-6 md:gap-x-8 md:gap-y-5">
            <Field index={0} label={t('graphics.report.property')}>
              {DEMO.property}
            </Field>
            <Field index={1} label={t('graphics.report.buyer')}>
              {DEMO.buyer}
            </Field>
            {cash}
            {why}
          </dl>
        ) : (
          <dl className="mt-3 grid gap-2.5">
            {why}
            {cash}
          </dl>
        )}
        {full ? (
          <div className="mk-fade mt-3 flex items-center justify-between gap-4 border-t border-line pt-3 md:mt-7 md:pt-5" style={bind('rp')}>
            <p className="hidden text-caption text-ink-2 sm:block">{t('graphics.report.foot')}</p>
            <Button asChild className="max-sm:w-full">
              <span>{t('graphics.report.review')}</span>
            </Button>
          </div>
        ) : (
          <div className="mk-rise" style={bind('rp', { '--rise': '6px' })}>
            <span className="mt-3.5 inline-flex h-7 items-center gap-1.5 rounded-full bg-cobalt-50 ps-2 pe-2.5 text-caption text-cobalt-700">
              <FileText size={16} strokeWidth={1.75} />
              {t('graphics.report.ready')}
            </span>
            <p className="mt-2.5 text-caption font-normal text-ink-2">{t('graphics.report.note')}</p>
          </div>
        )}
      </FileCard>
    </Graphic>
  )
}
