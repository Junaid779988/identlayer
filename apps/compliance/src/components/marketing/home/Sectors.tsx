/**
 * "Built for real estate first." One large card for the real estate pack and
 * the other packs stacked beside it (7 + 5). Every status is read from the
 * sector packs at build time: a pack is "Available now" only if the engine
 * would run it, and "Coming next" otherwise. Nothing here is typed by hand.
 */
import { SECTOR_PACK_IDS, SECTOR_PACKS, type SectorPackId } from '@identlayer/core'
import { cx, IndexTab, StatusPill } from '@identlayer/ui'
import { Check, Clock } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import type { CSSProperties } from 'react'
import { Reveal } from '../motion/Reveal'
import { SECTOR_LINKS } from '../site/links'
import { Arrow, Lead, Section } from '../site/parts'
import { sectorColour, sectorKey, sectorStage } from '../site/sectors'

const LEAD: SectorPackId = 'ae.real_estate'
const POINTS = ['identify', 'owners', 'funds', 'screen', 'report'] as const

export async function Sectors() {
  const t = await getTranslations('marketing.sectors')
  /* "Available now" only when a firm can choose the pack at sign-up. */
  const built = (id: SectorPackId) => sectorStage(id) === 'open'
  const status = (id: SectorPackId) =>
    built(id) ? (
      <StatusPill status="cleared" size="sm" label={t('availableNow')} />
    ) : (
      <span className="mk-next">
        <Clock aria-hidden size={18} strokeWidth={1.75} />
        {t('comingNext')}
      </span>
    )
  const lead = SECTOR_PACKS[LEAD]
  const others = SECTOR_PACK_IDS.filter((id) => id !== LEAD)
  return (
    <Section id="sectors" labelledBy="sectors-title" className="mk-sectors">
      <div className="mk-split-head">
        <Reveal>
          <h2 id="sectors-title" className="mk-h2">
            {t('title')}
          </h2>
        </Reveal>
        <Reveal step={1}>
          <Lead className="mk-lead-sm">{t('body')}</Lead>
        </Reveal>
      </div>
      <div className="mk-sector-grid">
        <Reveal className="mk-sector-main">
          <NextLink href={SECTOR_LINKS[LEAD]} className="mk-sector">
            <span className="mk-card-tab mk-rv-tab">
              <IndexTab sector={sectorColour(lead.colourToken)}>{t('ae_real_estate.tab')}</IndexTab>
            </span>
            <span className="mk-sector-face">
              <span className="mk-sector-top">
                <span>
                  <span className="mk-sector-name">{t('ae_real_estate.name')}</span>
                  <span className="mk-sector-lead">{t('ae_real_estate.body')}</span>
                </span>
                {status(LEAD)}
              </span>
              <span className="mk-sector-points">
                {POINTS.map((point) => (
                  <span key={point} className="mk-sector-point">
                    <Check aria-hidden size={20} strokeWidth={1.75} />
                    <span>
                      <b>{t(`ae_real_estate.points.${point}.title`)}</b>
                      <span>{t(`ae_real_estate.points.${point}.body`)}</span>
                    </span>
                  </span>
                ))}
              </span>
              <span className="mk-sector-go">
                {t('see')}
                <Arrow />
              </span>
            </span>
          </NextLink>
        </Reveal>
        <div className="mk-sector-side">
          {others.map((id, index) => {
            const key = sectorKey(id) as Exclude<ReturnType<typeof sectorKey>, 'ae_real_estate'>
            return (
              <Reveal key={id} step={(index + 1) as 1 | 2 | 3}>
                <NextLink href={SECTOR_LINKS[id]} className={cx('mk-sector', 'mk-sector-small')} style={{ '--i': index } as CSSProperties}>
                  <span className="mk-card-tab mk-rv-tab">
                    <IndexTab sector={sectorColour(SECTOR_PACKS[id].colourToken)}>{t(`${key}.tab`)}</IndexTab>
                  </span>
                  <span className="mk-sector-face">
                    <span className="mk-sector-name">{t(`${key}.name`)}</span>
                    <span className="mk-sector-lead">{t(`${key}.body`)}</span>
                    <span className="mk-sector-foot">
                      {status(id)}
                      <Arrow />
                    </span>
                  </span>
                </NextLink>
              </Reveal>
            )
          })}
        </div>
      </div>
    </Section>
  )
}
