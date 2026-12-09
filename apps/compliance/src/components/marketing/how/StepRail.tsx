/**
 * Under the "How it works" headline: the three steps as three stops on one
 * hairline, each a link to its chapter. The line draws and the stops rise in
 * order with the page's entrance (inner.css), with no script.
 */
import { getTranslations } from 'next-intl/server'
import type { CSSProperties } from 'react'

const STEPS = ['link', 'checks', 'decide'] as const

export async function StepRail() {
  const t = await getTranslations('marketing.how')
  return (
    <nav aria-label={t('railLabel')} className="mk-rail">
      <i className="mk-rail-line" aria-hidden />
      <ol>
        {STEPS.map((key, index) => (
          <li key={key} style={{ '--i': index } as CSSProperties}>
            <a href={`#step-${index + 1}`}>
              <b aria-hidden>{index + 1}</b>
              {t(`rail.${key}`)}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}
