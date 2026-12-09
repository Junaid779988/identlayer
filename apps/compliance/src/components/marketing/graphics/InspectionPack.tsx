/**
 * Graphic 6: the inspection pack manifest. Officer's view.
 *
 * An index card with a cobalt tab and two card edges behind it, because a
 * pack is a stack. Rows for each part of the record, each with its hash and a
 * green "Matches" mark. `layout="wide"` adds the record hash, who exported it
 * and the export button beside the rows; `layout="stack"` puts a short footer
 * under them and suits a narrow column.
 */
import { Button, cx } from '@identlayer/ui'
import { CircleCheck, FileText } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { DEMO } from './demo'
import { bind, FileCard, Graphic, HashChip, TypedHash, type GraphicProps } from './parts'

export async function InspectionPack({ layout = 'wide', className, ...graphic }: GraphicProps & { layout?: 'wide' | 'stack' }) {
  const t = await getTranslations('marketing')
  const wide = layout === 'wide'
  return (
    <Graphic name="pack" label={t('graphics.pack.alt')} className={cx('mk-arrive mk-pack', className)} {...graphic}>
      <i className="mk-pack-edge mk-pack-edge-2" />
      <i className="mk-pack-edge" />
      <FileCard tab={t('graphics.pack.tab')} sector="cobalt" faceClassName={cx(wide ? 'grid gap-8 p-5 sm:p-8 lg:grid-cols-12 lg:gap-6 lg:p-10' : 'p-4 md:p-7')}>
        <div className={cx(wide && 'lg:col-span-7')}>
          <h3 className={cx('text-ink', wide ? 'text-card md:text-section' : 'text-body font-semibold md:text-card')}>{DEMO.property}</h3>
          <p className="mt-0.5 text-caption font-normal text-ink-2 md:text-label">{t('graphics.pack.sub')}</p>
          <ul className={cx(wide ? 'mt-6' : 'mt-3 md:mt-4')}>
            {DEMO.pack.map((row, index) => (
              <li key={row.key} className={cx('mk-slide flex items-center gap-3 border-t border-line', wide ? 'py-3' : 'h-9 md:h-10')} style={bind(`v${index}`, { '--shift': '-10px' })}>
                <FileText size={18} strokeWidth={1.75} className="shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-caption md:text-label">{t(`graphics.pack.rows.${row.key}.title`)}</b>
                  {wide ? <span className="block truncate text-caption font-normal text-ink-2">{t(`graphics.pack.rows.${row.key}.body`)}</span> : null}
                </span>
                <HashChip className={cx(!wide && 'max-md:hidden')}>{row.hash}</HashChip>
                <span className="mk-slide inline-flex items-center gap-1 text-caption text-cleared-700" style={bind(`m${index}`, { '--shift': '6px' })}>
                  <CircleCheck size={16} strokeWidth={1.75} />
                  <span className={cx(wide ? 'max-sm:sr-only' : 'max-md:hidden')}>{t('graphics.pack.matches')}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        {wide ? (
          <div className="mk-fade flex flex-col rounded-evidence bg-mist p-5 lg:col-span-5 lg:p-6" style={bind('side')}>
            <p className="text-caption text-ink-2">{t('graphics.pack.hashTitle')}</p>
            <TypedHash lines={DEMO.recordHash} className="mt-2" />
            <p className="mt-3 text-caption font-normal text-ink-2">{t('graphics.pack.hashNote')}</p>
            <p className="mt-6 text-label text-ink lg:mt-auto lg:pt-6">{t('graphics.pack.by', { name: DEMO.officer })}</p>
            <p className="text-caption font-normal text-ink-2">{DEMO.exportedOn}</p>
            <span className="mk-fade mt-4 inline-flex" style={bind('btn')}>
              <Button asChild fullWidth>
                <span>{t('graphics.pack.export')}</span>
              </Button>
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4 border-t border-line pt-3 md:pt-5">
            <p className="text-caption text-ink-2 max-md:hidden">{t('graphics.pack.kept')}</p>
            <Button asChild className="max-md:w-full">
              <span>{t('graphics.pack.export')}</span>
            </Button>
          </div>
        )}
      </FileCard>
    </Graphic>
  )
}
