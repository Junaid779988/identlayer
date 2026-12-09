/**
 * "Each person sees only their part." Text on the leading side, and a small
 * picture of who sees what on the trailing side: one row per person. Only the
 * compliance officer's row carries the four things nobody else sees.
 */
import { cx } from '@identlayer/ui'
import { Eye } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Reveal } from '../motion/Reveal'
import { ArrowLink, Lead, Section } from '../site/parts'

const ROWS = ['agent', 'officer', 'buyer', 'developer'] as const

export async function Security() {
  const t = await getTranslations('marketing')
  const officerOnly = [t('security.only.risk'), t('security.only.matches'), t('security.only.decisions'), t('security.only.reports')]
  return (
    <Section tone="mist" labelledBy="security-title" className="mk-security" innerClassName="mk-7-5">
      <div>
        <Reveal>
          <h2 id="security-title" className="mk-h2">
            {t('security.title')}
          </h2>
        </Reveal>
        <Reveal step={1}>
          <Lead>{t('security.body')}</Lead>
        </Reveal>
        <Reveal step={2} className="mk-after">
          <ArrowLink href="/security">{t('security.more')}</ArrowLink>
        </Reveal>
      </div>
      <Reveal step={1} className="mk-access" role="img" aria-label={t('security.alt')}>
        <ul aria-hidden>
          {ROWS.map((row) => {
            const officer = row === 'officer'
            return (
              <li key={row} className={cx('mk-access-row', officer && 'is-officer')}>
                <span className="mk-access-who">{t(`security.${row}.who`)}</span>
                <span className="mk-access-sees">{t(`security.${row}.sees`)}</span>
                {officer ? (
                  <span className="mk-access-only">
                    <Eye size={16} strokeWidth={1.75} />
                    {t('security.only.sees')}
                  </span>
                ) : null}
                {officer ? (
                  <span className="mk-access-chips">
                    {officerOnly.map((label) => (
                      <span key={label}>{label}</span>
                    ))}
                  </span>
                ) : null}
              </li>
            )
          })}
        </ul>
      </Reveal>
    </Section>
  )
}
