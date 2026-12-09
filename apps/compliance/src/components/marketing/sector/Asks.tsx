/**
 * "What is checked on every deal": four asks of the rules, each with what
 * identlayer does about it, beside a pinned buyer file that runs the check as
 * its words arrive (ScrollSequence, timeline `checks`). On narrow screens the
 * pin would cover the words, so each chapter carries its own picture instead
 * and the pinned file is not shown.
 *
 * Each chapter's source line is read from the real estate pack: the document
 * and section of the check's own source, linked to the published document.
 */
import { aeRealEstate, type RequiredCheck } from '@identlayer/core'
import { ArrowUpRight } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import type { CSSProperties, ReactNode } from 'react'
import { BuyerFile } from '../graphics/BuyerFile'
import { DocumentsPanel, FundsPanel, OwnershipTree, ScreeningPanel } from '../graphics/panels'
import { varsAt } from '../graphics/timelines'
import { styleOf } from '../motion/ease'
import { ScrollSequence } from '../motion/ScrollSequence'
import { Caption, Lead } from '../site/parts'
import { Reveal } from '../motion/Reveal'

const ASKS = [
  { key: 'identity', check: 'identity' },
  { key: 'owners', check: 'beneficial_owners' },
  { key: 'funds', check: 'source_of_funds' },
  { key: 'screening', check: 'screening' },
] as const

function packCheck(id: string): RequiredCheck | undefined {
  return aeRealEstate.requiredChecks.company.find((check) => check.id === id)
}

/** "Cabinet Resolution No. 134 of 2025, the Executive Regulations of ..." reads as "Cabinet Resolution No. 134 of 2025". */
function shortTitle(title: string): string {
  const cut = [title.indexOf(', '), title.indexOf(' on ')].filter((index) => index > 0)
  return cut.length > 0 ? title.slice(0, Math.min(...cut)) : title
}

export async function Asks() {
  const t = await getTranslations('marketing.realEstate.asks')
  const g = await getTranslations('marketing.graphics')
  const pictures: Record<(typeof ASKS)[number]['key'], ReactNode> = {
    identity: <DocumentsPanel play />,
    owners: <OwnershipTree play note />,
    funds: <FundsPanel play />,
    screening: <ScreeningPanel play />,
  }
  return (
    <ScrollSequence name="checks" steps={4} id="checks" labelledBy="asks-title" className="re-asks mk-mist" style={styleOf(varsAt('checks', 1)) as CSSProperties}>
      <div className="mk-wrap">
        <div className="re-asks-head">
          <Reveal>
            <h2 id="asks-title" className="mk-h2">
              {t('title')}
            </h2>
          </Reveal>
          <Reveal step={1}>
            <Lead>{t('lead')}</Lead>
          </Reveal>
        </div>
        <div className="re-asks-in">
          <div className="re-asks-stage" data-seq-stage>
            <div className="re-stage re-asks-file">
              <BuyerFile inherit label={t('alt')} />
            </div>
            <Caption>{g('officerCaption')}</Caption>
          </div>
          <ol className="re-asks-list">
            {ASKS.map((ask, index) => {
              const source = packCheck(ask.check)?.source
              return (
                <li key={ask.key} className="re-ask" data-seq-chapter>
                  <p className="re-ask-step">
                    <i>{index + 1}</i>
                    {t(`${ask.key}.step`)}
                  </p>
                  <h3 className="re-ask-title">{t(`${ask.key}.title`)}</h3>
                  <dl className="re-ask-pair">
                    <div>
                      <dt>{t('rule')}</dt>
                      <dd>{t(`${ask.key}.rule`)}</dd>
                    </div>
                    <div>
                      <dt>{t('does')}</dt>
                      <dd>{t(`${ask.key}.does`)}</dd>
                    </div>
                  </dl>
                  {source?.kind === 'guidance' ? (
                    <a className="re-ask-source" href={source.url} rel="noopener" target="_blank">
                      {t('source', { document: shortTitle(source.document), section: source.section })}
                      <ArrowUpRight aria-hidden size={14} strokeWidth={1.75} />
                    </a>
                  ) : null}
                  <div className="re-ask-picture">{pictures[ask.key]}</div>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </ScrollSequence>
  )
}
