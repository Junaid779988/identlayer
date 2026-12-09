/**
 * One chapter of the rule digest on /real-estate (DIRECTION.md, section
 * 10.2): the ink rule, the head, then the rule itself in mono against an ink
 * line in columns 1 to 5 with its footnote under it, what identlayer does at
 * lede size in columns 7 to 12, and the chapter's own drawing underneath.
 */
import type { ReactNode } from 'react'
import { getTranslations } from 'next-intl/server'
import { say } from '../site/rich'
import { Head, Lede, Notes, Section } from '../site/type'
import { RE_WORDS, type Chapter as ChapterId } from './words'

type Loose = { rich: (key: never, values?: never) => ReactNode }

export async function Chapter({ id, notes, className, children }: { id: ChapterId; notes: readonly string[]; className?: string; children: ReactNode }) {
  const t = (await getTranslations('marketing.realEstate')) as unknown as Loose
  const key = (name: string) => `${id}.${name}` as never
  const scope = 're'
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
      {children}
    </Section>
  )
}
