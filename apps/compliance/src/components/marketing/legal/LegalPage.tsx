/**
 * The privacy notice and the terms, both drafts (docs/site/DIRECTION.md,
 * section 10.14). Reading width, a contents list that stays in view on wide
 * screens, and the draft card first, in the hold tint with an icon and a
 * label (never colour alone).
 *
 * Details the company has not supplied are written in square brackets in
 * marketing.json and drawn as placeholders here, so nobody mistakes them for
 * facts. The list of them is question 58 in docs/OPEN_QUESTIONS.md.
 */
import { FilePen } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Fragment, type ReactNode } from 'react'

export type LegalSection = { id: string; title: string; body: string }

/** "[Company legal name]" becomes a marked placeholder; everything else is plain text. */
function withPlaceholders(text: string): ReactNode {
  return text.split(/(\[[^\]]+\])/g).map((part, index) =>
    part.startsWith('[') && part.endsWith(']') ? (
      <mark key={index} className="mk-lg-ph">
        {part}
      </mark>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  )
}

export async function LegalPage({ title, sections }: { title: string; sections: readonly LegalSection[] }) {
  const t = await getTranslations('marketing.legal')
  return (
    <article aria-labelledby="legal-title" className="mk-lg">
      <div className="mk-wrap mk-lg-grid">
        <header className="mk-lg-head">
          <h1 id="legal-title" className="mk-lg-title">
            {title}
          </h1>
          <p className="mk-lg-dated">{t('dated')}</p>
          <div className="mk-lg-draft" role="note" data-testid="legal-draft">
            <span className="mk-lg-draft-label">
              <FilePen aria-hidden size={20} strokeWidth={1.75} />
              {t('draft')}
            </span>
            <p>{t('draftBody')}</p>
            <p className="mk-lg-draft-ph">{withPlaceholders(t('placeholders'))}</p>
          </div>
        </header>
        <nav aria-labelledby="legal-contents" className="mk-lg-toc">
          <p id="legal-contents" className="mk-lg-toc-title">
            {t('contents')}
          </p>
          <ol>
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.title}</a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="mk-lg-body">
          {sections.map((section, index) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-h`} className="mk-lg-section">
              <h2 id={`${section.id}-h`}>
                <span className="mk-lg-n" aria-hidden>
                  {index + 1}
                </span>
                {section.title}
              </h2>
              <p>{withPlaceholders(section.body)}</p>
            </section>
          ))}
        </div>
      </div>
    </article>
  )
}
