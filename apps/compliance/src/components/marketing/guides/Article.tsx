/**
 * One guide, set as a feature (docs/site/v2/DIRECTION.md, section 10.8): the
 * question as the display head, the answer first at lede size, the rule quoted
 * in mono, one drawing, then the reading in a single measure with its notes in
 * the margin, "How identlayer handles this" in two sentences, and the sources.
 *
 * Each block prints the notes its own paragraphs cite, beside them on wide
 * screens and after them on a phone. A note cited in two blocks is printed in
 * both, each under its own scope, so every marker links to the copy next to it.
 */
import type { ReactNode } from 'react'
import { getTranslations } from 'next-intl/server'
import { say } from '../site/rich'
import { Button, Head, Lede, Notes, Section, TextLink } from '../site/type'
import { ROUTES } from '../site/links'
import { GUIDE_WORDS, GUIDES, RELATED, type Guide } from './guides'
import { SOURCES } from './sources'

type Loose = { rich: (key: never, values?: never) => ReactNode; raw: (key: never) => unknown } & ((key: never, values?: never) => string)

const MARK = /<n>(\d+)<\/n>/g

/** The note numbers a set of messages cites, in order of first use. */
export function cited(messages: readonly string[]): string[] {
  const seen: string[] = []
  for (const message of messages) for (const match of message.matchAll(MARK)) if (match[1] && !seen.includes(match[1])) seen.push(match[1])
  return seen
}

export async function Article({ guide, drawing }: { guide: Guide; drawing: ReactNode }) {
  const t = (await getTranslations(`marketing.guides.items.${guide.key}`)) as unknown as Loose
  const a = await getTranslations('marketing.guides.article')
  const docs = (await getTranslations('marketing.guides.docs')) as unknown as Loose
  const k = (key: string) => key as never
  const line = (key: string, scope: string) => say(t, k(key), scope, GUIDE_WORDS)
  const notes = (numbers: string[], scope: string) => numbers.map((n) => ({ n, text: line(`notes.n${n}`, scope) }))

  const sections = t.raw(k('sections')) as Record<string, Record<string, string>>
  const id = guide.key
  const top = cited([t.raw(k('answer')) as string, t.raw(k('rule')) as string])
  const next = GUIDES[(GUIDES.findIndex((g) => g.key === guide.key) + 1) % GUIDES.length]!
  const items = (await getTranslations('marketing.guides.items')) as unknown as Loose
  const nextTitle = items(k(`${next.key}.title`))
  const related = RELATED[guide.key].map((key) => GUIDES.find((g) => g.key === key)!).filter((g) => g.key !== next.key)

  return (
    <article className="ed-guide" aria-labelledby={`${id}-head`}>
      <Section className="ed-g-open" labelledBy={`${id}-head`} rule={false}>
        <Head as="h1" size="xl" id={`${id}-head`}>
          {t(k('title'))}
        </Head>
        <div className="ed-g-dateline">
          <p>{a('checked', { checked: GUIDE_WORDS.checked })}</p>
          <p>{a('advice')}</p>
        </div>
        <Lede className="ed-g-answer">
          <p>{line('answer', `${id}-top`)}</p>
        </Lede>
        <blockquote className="ed-g-rule">
          <p>{line('rule', `${id}-top`)}</p>
        </blockquote>
        <Notes className="ed-g-topnotes" scope={`${id}-top`} label={a('notesLabel')} notes={notes(top, `${id}-top`)} />
      </Section>

      <div className="ed-wrap ed-grid ed-g-figure">{drawing}</div>

      <div className="ed-wrap ed-grid ed-g-body">
        {Object.entries(sections).map(([sid, block]) => {
          const paras = Object.keys(block).filter((key) => key !== 'title')
          const scope = `${id}-${sid}`
          const numbers = cited(paras.map((p) => block[p] ?? ''))
          return (
            <section key={sid} className="ed-g-part" aria-labelledby={`${scope}-head`}>
              <div className="ed-g-text">
                <h2 id={`${scope}-head`} className="ed-g-h2">
                  {line(`sections.${sid}.title`, scope)}
                </h2>
                {paras.map((p) => (
                  <p key={p}>{line(`sections.${sid}.${p}`, scope)}</p>
                ))}
              </div>
              {numbers.length ? <Notes scope={scope} label={a('notesLabel')} notes={notes(numbers, scope)} /> : null}
            </section>
          )
        })}
      </div>

      <Section className="ed-g-handles" labelledBy={`${id}-handles`}>
        <h2 id={`${id}-handles`} className="ed-g-h2">
          {a('handles')}
        </h2>
        <Lede className="ed-g-handles-text">
          <p>{line('handles', `${id}-handles`)}</p>
        </Lede>
      </Section>

      <Section className="ed-g-sources" labelledBy={`${id}-sources`}>
        <div className="ed-g-dateline">
          <p>{a('checked', { checked: GUIDE_WORDS.checked })}</p>
          <p>{a('advice')}</p>
        </div>
        <div className="ed-g-sourcelist">
          <h2 id={`${id}-sources`} className="ed-g-h2">
            {a('sources')}
          </h2>
          <ol>
            {guide.docs.map((doc) => (
              <li key={doc}>
                <a href={SOURCES[doc].url} rel="noopener noreferrer" target="_blank">
                  {say(docs, k(doc), 'sources', GUIDE_WORDS)}
                </a>
                <span className="ed-g-host">{a('host')}</span>
              </li>
            ))}
          </ol>
          <p className="ed-g-fine">{a('sourcesNote')}</p>
        </div>
      </Section>

      <Section className="ed-g-next" labelledBy={`${id}-next`}>
        <p className="ed-g-nextlabel" id={`${id}-next`}>
          {a('next')}
        </p>
        <p className="ed-g-nexttitle">
          <a href={`${ROUTES.guides}/${next.slug}`}>{nextTitle}</a>
        </p>
        {related.length ? (
          <nav className="ed-g-related" aria-labelledby={`${id}-related`} data-testid="guide-related">
            <p className="ed-g-nextlabel" id={`${id}-related`}>
              {a('related')}
            </p>
            <ul>
              {related.map((other) => (
                <li key={other.key}>
                  <a href={`${ROUTES.guides}/${other.slug}`}>{items(k(`${other.key}.title`))}</a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div className="ed-g-actions">
          <TextLink href={ROUTES.guides}>{a('all')}</TextLink>
          <Button href={ROUTES.walkthrough} variant="line">
            {a('walkthrough')}
          </Button>
        </div>
      </Section>
    </article>
  )
}
