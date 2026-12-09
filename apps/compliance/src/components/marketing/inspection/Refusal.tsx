/**
 * What the officer sees when a pack fails its check: the export is stopped
 * and the file that no longer matches is named. The reason is the wording
 * `verifyManifest` returns (packages/core/src/platform/manifest.ts).
 */
import { cx } from '@identlayer/ui'
import { CircleX } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'

export async function Refusal({ className }: { className?: string }) {
  const t = await getTranslations('marketing')
  return (
    <div role="img" aria-label={t('inspection.manifest.alt')} className={cx('mk-refusal', className)}>
      <div aria-hidden>
        <p className="mk-refusal-deal">{t('graphics.pack.tab')}</p>
        <p className="mk-refusal-prop">{DEMO.property}</p>
        <div className="mk-refusal-box">
          <CircleX size={20} strokeWidth={1.75} />
          <div>
            <p className="mk-refusal-title">{t('inspection.manifest.refused')}</p>
            <p className="mk-refusal-reason">{t('inspection.manifest.reason')}</p>
            <p className="mk-refusal-note">{t('inspection.manifest.nothing')}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
