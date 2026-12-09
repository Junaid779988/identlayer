/**
 * "Who does what": four rows, one per part of a deal. The fourth, the
 * compliance officer, is the only row marked "Decides". identlayer's row says
 * in words that it recommends and never decides.
 */
import { cx } from '@identlayer/ui'
import { PenLine } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { BrandMark } from '@/components/BrandMark'
import { Reveal } from '../motion/Reveal'
import { Lead, Section } from '../site/parts'

const ROWS = ['agent', 'buyer', 'identlayer', 'officer'] as const

export async function Roles() {
  const t = await getTranslations('marketing.how.roles')
  return (
    <Section tone="mist" labelledBy="roles-title" innerClassName="mk-7-5 mk-roles">
      <div>
        <Reveal>
          <h2 id="roles-title" className="mk-h2">
            {t('title')}
          </h2>
        </Reveal>
        <Reveal step={1}>
          <Lead>{t('lead')}</Lead>
        </Reveal>
      </div>
      <Reveal step={1} role="img" aria-label={t('alt')}>
        <ol aria-hidden className="mk-roles-list">
          {ROWS.map((row, index) => {
            const officer = row === 'officer'
            return (
              <li key={row} className={cx('mk-role', officer && 'is-officer')}>
                <span className="mk-role-n">{index + 1}</span>
                <span className="mk-role-who">
                  {row === 'identlayer' ? <BrandMark variant="mark" size={18} /> : null}
                  {t(`${row}.who`)}
                </span>
                <span className="mk-role-does">{t(`${row}.does`)}</span>
                {officer ? (
                  <span className="mk-role-decides">
                    <PenLine size={16} strokeWidth={1.75} />
                    {t('decides')}
                  </span>
                ) : null}
              </li>
            )
          })}
        </ol>
      </Reveal>
    </Section>
  )
}
