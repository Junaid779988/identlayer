/**
 * Graphic 7, small form: a row of bare index tabs on a hairline, rising in
 * sequence. Used above closing headlines and on the 404 page.
 *
 * The colours mean what they mean in the product: lagoon is real estate,
 * saffron precious metals, iris corporate services, rose auditors. Cobalt is
 * a file with no sector. Never use them as decoration elsewhere.
 */
import { cx, sectorTab, type Sector } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { bind, Graphic, type GraphicProps } from './parts'

const FOUR: readonly Sector[] = ['lagoon', 'saffron', 'iris', 'rose']

export async function SectorTabsRow({ sectors = FOUR, className, ...graphic }: GraphicProps & { sectors?: readonly Sector[] }) {
  const t = await getTranslations('marketing')
  return (
    <Graphic name="tabs" label={t('sectors.alt')} className={cx('mk-tabs-row', className)} {...graphic}>
      <span className="flex h-full items-end justify-center gap-2.5">
        {sectors.map((sector, index) => (
          <i key={`${sector}-${index}`} className={cx('mk-tabs-row-tab', sectorTab[sector])} style={bind(`u${index}`)} />
        ))}
      </span>
    </Graphic>
  )
}
