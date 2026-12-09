/**
 * The privacy notice and the terms, both drafts (docs/site/v2/DIRECTION.md,
 * section 10.11). The draft statement is the first paragraph, in lede type,
 * with no tint and no card. Each part is a ruled row: its head on the left,
 * its words on the right.
 *
 * Details the company has not supplied are written in square brackets in
 * marketing.json and set here as marked placeholders, so nobody mistakes
 * them for facts (docs/OPEN_QUESTIONS.md, question 65).
 */
import { getTranslations } from 'next-intl/server'
import { Fragment, type ReactNode } from 'react'
import { Head, Lede, Notes, Section } from '../site/type'
import { say } from '../site/rich'

/** "[Company legal name]" becomes a marked placeholder; everything else passes through. */
function marked(node: ReactNode): ReactNode {
  if (typeof node === 'string') {
    return node.split(/(\[[^\]]+\])/g).map((part, index) =>
      part.startsWith('[') && part.endsWith(']') ? (
        <mark key={index} className="ed-lg-ph">
          {part}
        </mark>
      ) : (
        <Fragment key={index}>{part}</Fragment>
      ),
    )
  }
  if (Array.isArray(node)) return node.map((child, index) => <Fragment key={index}>{marked(child)}</Fragment>)
  return node
}

export async function Legal({ page, keys, notes = [] }: { page: 'privacy' | 'terms'; keys: readonly string[]; notes?: readonly string[] }) {
  const t = await getTranslations('marketing.legal')
  const p = await getTranslations(`marketing.legal.${page}`)
  /* Keys are built from `keys`, so they are typed loosely here; the page passes only keys that exist. */
  const raw = (key: string) => String(p.raw(key as never))
  return (
    <>
      <Section className="ed-co-top ed-lg-top" labelledBy="lg-head" rule={false}>
        <Head as="h1" id="lg-head" size="xl">
          {p('title')}
        </Head>
        <p className="ed-lg-dated">{t('dated')}</p>
        <Lede>
          <p data-testid="legal-draft">{t('draft')}</p>
          <p>{marked(t('placeholders'))}</p>
        </Lede>
      </Section>
      <section className="ed-lg-body" aria-label={p('title')}>
        <div className="ed-wrap ed-grid">
          {keys.map((key) => {
            const body = raw(`sections.${key}.body`)
            return (
              <section key={key} id={key} className="ed-lg-part" aria-labelledby={`${key}-h`}>
                <h2 id={`${key}-h`}>{raw(`sections.${key}.title`)}</h2>
                <p>{body.includes('<n>') ? marked(say(p, `sections.${key}.body` as never, page)) : marked(body)}</p>
              </section>
            )
          })}
          {notes.length > 0 ? (
            <div className="ed-lg-part">
              <Notes className="ed-lg-notes" scope={page} label={t('notesLabel')} notes={notes.map((n) => ({ n, text: say(p, `notes.n${n}` as never, page) }))} />
            </div>
          ) : null}
        </div>
      </section>
    </>
  )
}
