/**
 * One of the sector pages under /sectors/ (DIRECTION.md, section 10.3).
 *
 * Everything that could go stale is read from the pack at build time:
 * whether the pack is built, whether sign-up offers it (sectorStage), and
 * which checks the pack holds. A page never says "Available now" for a pack a
 * firm cannot choose, and never states a rule, an amount or a deadline for a
 * sector it does not serve yet.
 */
import { SECTOR_PACKS, type RequiredCheck, type SectorPackId } from '@identlayer/core'
import { IndexTab, StatusPill } from '@identlayer/ui'
import { Clock } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { SectorTabsRow } from '../graphics/SectorTabs'
import { Reveal } from '../motion/Reveal'
import { ArrowLink, Section } from '../site/parts'
import { ROUTES } from '../site/links'
import { sectorColour, sectorKey, sectorStage, type SectorSlug } from '../site/sectors'

type ComingKey = 'ae_dpms' | 'ae_csp' | 'ae_auditors'
type CheckKey = 'identity' | 'representatives' | 'screening' | 'source_of_funds' | 'source_of_wealth' | 'beneficial_owners' | 'senior_managing_official' | 'nominees' | 'arrangement_parties'
const CHECK_KEYS: readonly string[] = ['identity', 'representatives', 'screening', 'source_of_funds', 'source_of_wealth', 'beneficial_owners', 'senior_managing_official', 'nominees', 'arrangement_parties']

/** The checks a pack runs on a company customer, the fullest list, in the pack's own order. */
function packChecks(id: SectorPackId): CheckKey[] {
  const pack = SECTOR_PACKS[id]
  if (pack.status !== 'built') return []
  const checks: RequiredCheck[] = pack.requiredChecks.company
  return checks.map((check) => check.id).filter((key): key is CheckKey => CHECK_KEYS.includes(key))
}

export async function ComingSector({ id, slug }: { id: SectorPackId; slug: SectorSlug }) {
  const t = await getTranslations('marketing')
  const key = sectorKey(id) as ComingKey
  const stage = sectorStage(id)
  const colour = sectorColour(SECTOR_PACKS[id].colourToken)
  const lower = t(`sectorPage.sectors.${key}.lower`)
  const checks = packChecks(id)
  const state = t(`sectorPage.card.${stage}`)
  const open = stage === 'open'
  return (
    <>
      <section className="re-hero se-hero" aria-labelledby="se-title">
        <div className="mk-wrap re-hero-in">
          <div className="re-hero-text">
            <h1 id="se-title" className="re-h1">
              {t(`sectors.${key}.name`)}
            </h1>
            <p className="se-status">
              {open ? (
                <StatusPill status="cleared" label={t('sectorPage.availableNow')} />
              ) : (
                <>
                  <Clock aria-hidden size={20} strokeWidth={1.75} />
                  {t('sectorPage.comingNext')}
                </>
              )}
            </p>
            <p className="re-hero-sub">{t(`sectorPage.sectors.${key}.sub`)}</p>
            <div className="mk-cta re-hero-cta">
              <NextLink href={`${ROUTES.contact}?sector=${slug}`} className="mk-btn mk-btn-primary">
                {t('sectorPage.tell.button')}
              </NextLink>
              <NextLink href="/real-estate" className="mk-btn mk-btn-quiet">
                {t('sectorPage.meanwhile.realEstate')}
              </NextLink>
            </div>
          </div>
          <figure className="re-hero-fig">
            <div className="re-stage se-stage">
              <div role="img" aria-label={t('sectorPage.card.alt', { sector: lower, state })} className="se-card-wrap">
                <div aria-hidden className="mk-card se-card">
                  <span className="mk-card-tab">
                    <IndexTab sector={colour}>{t(`sectors.${key}.tab`)}</IndexTab>
                  </span>
                  <div className="se-card-face">
                    <div className="se-card-head">
                      <span className="se-ring" />
                      <span>
                        <b>{t(`sectors.${key}.name`)}</b>
                        {open ? (
                          <StatusPill status="cleared" size="sm" label={t('sectorPage.availableNow')} className="mt-1.5" />
                        ) : (
                          <span className="se-card-state">
                            <Clock size={16} strokeWidth={1.75} />
                            {t('sectorPage.comingNext')}
                          </span>
                        )}
                      </span>
                    </div>
                    {checks.length > 0 ? <p className="se-card-label">{t('sectorPage.card.checks')}</p> : null}
                    <ul className="se-rows">
                      {checks.length > 0
                        ? checks.map((check) => (
                            <li key={check}>
                              <i className="se-hollow" />
                              {t(`sectorPage.checks.${check}`)}
                            </li>
                          ))
                        : [0, 1, 2, 3].map((index) => (
                            <li key={index} className="is-blank">
                              <i className="se-hollow" />
                              <i className="se-bar" />
                            </li>
                          ))}
                    </ul>
                    <p className="se-card-note">{state}</p>
                  </div>
                </div>
              </div>
            </div>
          </figure>
        </div>
      </section>

      <Section labelledBy="where-title" className="se-where">
        <div className="se-reading">
          <Reveal>
            <h2 id="where-title" className="mk-h2">
              {t('sectorPage.where.title')}
            </h2>
          </Reveal>
          <Reveal step={1} className="re-prose">
            <p className="re-prose-lead">{t(`sectorPage.where.${stage}`, { sector: lower })}</p>
            <p>{t('sectorPage.where.supervisor', { sector: lower })}</p>
          </Reveal>
        </div>
      </Section>

      <Section tone="mist" labelledBy="tell-title" className="se-tell">
        <Reveal className="se-tell-in">
          <SectorTabsRow sectors={[colour]} play={0.9} className="se-tell-tab" />
          <h2 id="tell-title" className="mk-h2">
            {t('sectorPage.tell.title')}
          </h2>
          <p className="se-tell-body">{t('sectorPage.tell.body')}</p>
          <NextLink href={`${ROUTES.contact}?sector=${slug}`} className="mk-btn mk-btn-primary se-tell-btn">
            {t('sectorPage.tell.button')}
          </NextLink>
        </Reveal>
      </Section>

      <Section labelledBy="meanwhile-title" className="se-meanwhile">
        <h2 id="meanwhile-title" className="se-meanwhile-title">
          {t('sectorPage.meanwhile.title')}
        </h2>
        <div className="se-links">
          <ArrowLink href="/real-estate">{t('sectorPage.meanwhile.realEstate')}</ArrowLink>
          <ArrowLink href="/guides">{t('sectorPage.meanwhile.guides')}</ArrowLink>
        </div>
      </Section>
    </>
  )
}
