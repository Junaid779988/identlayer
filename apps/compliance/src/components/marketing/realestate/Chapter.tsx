/**
 * One chapter of the rule digest on /real-estate (DIRECTION.md, section
 * 10.2): the ink rule, the head, then the rule itself in mono against an ink
 * line in columns 1 to 5 with its footnote under it, what identlayer does at
 * lede size in columns 7 to 12, and the chapter's own drawing underneath.
 * A chapter may link the guides that explain its rule at length, under what
 * identlayer does.
 */
import type { ReactNode } from 'react'
import { getTranslations } from 'next-intl/server'
import { say } from '../site/rich'
import { GUIDES, type GuideKey } from '../guides/guides'
import { ROUTES } from '../site/links'
import { Head, Lede, Notes, Section, TextLink } from '../site/type'
import { RE_WORDS, type Chapter as ChapterId } from './words'

type Loose = { rich: (key: never, values?: never) => ReactNode }

export async function Chapter({ id, notes, guides = [], className, children }: { id: ChapterId; notes: readonly string[]; guides?: readonly GuideKey[]; className?: string; children: ReactNode }) {
  const t = (await getTranslations('marketing.realEstate')) as unknown as Loose
  const key = (name: string) => `${id}.${name}` as never
  const scope = 're'
  const page = await getTranslations('marketing.realEstate')
  const titles = await getTranslations('marketing.guides.items')
  const linked = guides.map((key) => GUIDES.find((guide) => guide.key === key)!)
  return (
    <Section id={id} className={['ed-ch', className].filter(Boolean).join(' ')} labelledBy={`${id}-head`}>
      <Head id={`${id}-head`}>{say(t, key('title'), scope, RE_WORDS)}</Head>
      <div className="ed-ch-rule">
        <p className="ed-ch-law">{say(t, key('rule'), scope, RE_WORDS)}</p>
        <Notes scope={scope} notes={notes.map((n) => ({ n, text: say(t, key(`notes.n${n}`), scope, RE_WORDS) }))} />
      </div>
      <Lede className="ed-ch-does">
        <p>{say(t, key('does'), scope, RE_WORDS)}</p>
      </Lede>
      {linked.length ? (
        <nav className="ed-ch-guides" aria-label={page('readGuides')} data-testid="chapter-guides">
          <p className="ed-ch-guides-label">{page('readGuides')}</p>
          <ul>
            {linked.map((guide) => (
              <li key={guide.key}>
                <TextLink href={`${ROUTES.guides}/${guide.slug}`}>{titles(`${guide.key}.title` as never)}</TextLink>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {children}
    </Section>
  )
}
