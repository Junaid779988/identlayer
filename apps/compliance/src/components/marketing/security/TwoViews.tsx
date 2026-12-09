/**
 * No tipping off, shown: one deal's record as the officer sees it and as the
 * agent sees it. The officer's view has every entry, numbered and hashed,
 * including the report draft (officer only). The agent's view leaves that
 * entry out, drops the numbers and hashes (so no gap shows), and gives the
 * screening and the decision without their detail. This is what
 * `redactForRole` in packages/core/src/platform/events.ts does.
 */
import { cx } from '@identlayer/ui'
import { Lock } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { DEMO, type SpineWhat } from '../graphics/demo'

export async function TwoViews() {
  const t = await getTranslations('marketing')
  const who: Record<string, string> = {
    agent: DEMO.agent,
    system: t('graphics.spine.system'),
    buyer: t('graphics.spine.buyer'),
    officer: t('graphics.spine.officer', { name: DEMO.officer }),
    systemOfficer: t('graphics.spine.system'),
  }
  const entries = DEMO.spine.map((entry, index) => ({ ...entry, seq: index + 1 })).reverse()
  const agentWhat = (what: SpineWhat) => (what === 'screening' ? t('securityPage.tipping.agentWhat.screening') : what === 'decision' ? t('securityPage.tipping.agentWhat.decision') : t(`graphics.spine.${what}`))
  return (
    <div role="img" aria-label={t('securityPage.tipping.alt')} className="mk-tv">
      <div aria-hidden className="mk-tv-in">
        <figure className="mk-tv-col">
          <figcaption>{t('securityPage.tipping.officer')}</figcaption>
          <ol>
            {entries.map((entry) => {
              const only = entry.who === 'systemOfficer'
              return (
                <li key={entry.hash} className={cx('mk-tv-ent', only && 'is-only')}>
                  <span className="mk-tv-seq">{entry.seq}</span>
                  <span className="mk-tv-body">
                    <span className="mk-tv-when">
                      <b>{entry.time}</b>
                      {who[entry.who]}
                    </span>
                    <span className="mk-tv-what">{t(`graphics.spine.${entry.what}`)}</span>
                  </span>
                  {only ? (
                    <span className="mk-tv-only">
                      <Lock size={14} strokeWidth={1.75} />
                      {t('securityPage.tipping.officerOnly')}
                    </span>
                  ) : (
                    <code className="mk-tv-hash">{entry.hash}</code>
                  )}
                </li>
              )
            })}
          </ol>
        </figure>
        <figure className="mk-tv-col">
          <figcaption>{t('securityPage.tipping.agent')}</figcaption>
          <ol>
            {entries
              .filter((entry) => entry.who !== 'systemOfficer')
              .map((entry) => (
                <li key={entry.hash} className="mk-tv-ent">
                  <span className="mk-tv-body">
                    <span className="mk-tv-when">
                      <b>{entry.time}</b>
                      {who[entry.who]}
                    </span>
                    <span className="mk-tv-what">{agentWhat(entry.what)}</span>
                  </span>
                </li>
              ))}
          </ol>
        </figure>
      </div>
    </div>
  )
}
