/**
 * One sector page (brief 7.6; docs/site/v2/DIRECTION.md, section 10.12), in
 * the shape of /real-estate: the head and its contents, then a ledger of what
 * a firm in the sector can use today, who the rules come from, one chapter
 * per duty (the rule in mono with its footnote on the left, what identlayer
 * does at lede size on the right, one drawing underneath), and a closing with
 * the two things a visitor can do now.
 *
 * Static. The availability is said once, in the ledger, in words with icons.
 * Every regulatory sentence is traced to its rows in ./cite.ts.
 */
import { ICON_SIZE } from '@identlayer/ui'
import { getSectorPack } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { plain, say } from '../site/rich'
import { ROUTES } from '../site/links'
import { Body, Button, Head, Lede, Notes, Section, TextLink } from '../site/type'
import { guideForSector } from '../guides/guides'
import { SectorDrawing } from './Drawings'
import { SECTOR_PAGES, type LedgerStatus, type SectorKey } from './words'

type Loose = { rich: (key: never, values?: never) => ReactNode } & ((key: never, values?: never) => string)

const ICON: Record<LedgerStatus, ReactNode> = {
  inPlace: <path d="M4 12l5 5L20 6" />,
  demo: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="1" />
      <path d="M4 9h16" />
    </>
  ),
  seam: (
    <>
      <path d="M9 3v4M15 3v4" />
      <path d="M7 7h10v4a5 5 0 0 1-10 0z" />
      <path d="M12 16v5" strokeDasharray="2 2" />
    </>
  ),
  notConfirmed: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v5M12 16v.5" />
    </>
  ),
  notOffered: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M8 12h8" />
    </>
  ),
}

/** Status in the ledger: an icon and a word, never colour alone. */
function LedgerWord({ status, label }: { status: LedgerStatus; label: string }) {
  return (
    <span className="ed-sx-state" data-status={status}>
      <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden>
        {ICON[status]}
      </svg>
      {label}
    </span>
  )
}

export async function SectorPage({ sector }: { sector: SectorKey }) {
  const spec = SECTOR_PAGES[sector]
  const all = (await getTranslations('marketing.sectors')) as unknown as Loose
  const key = (name: string) => `${sector}.${name}` as never
  const shared = (name: string) => `shared.${name}` as never
  const scope = `sx-${sector}`
  const pack = getSectorPack(spec.pack)
  /* Checks pass (brief 7.5): the plain-language guide built from this sector's own pack. */
  const guide = guideForSector(sector)
  const guideTitle = guide === undefined ? null : ((await getTranslations('marketing.guides.items')) as unknown as Loose)(`${guide.key}.title` as never)
  const counts = { redFlags: String(pack.redFlags.length), riskFactors: String(pack.riskFactors.length), reports: String(pack.reportTypes.length) }

  return (
    <>
      <section className="ed-rhero ed-shero" aria-labelledby="sx-head">
        <div className="ed-wrap ed-grid">
          <Head as="h1" id="sx-head">
            {all(key('hero.title'))}
          </Head>
          <p className="ed-rhero-stand">{all(key('hero.standfirst'))}</p>
          <nav className="ed-rcontents" aria-label={all(shared('contents'))}>
            <ol>
              {[{ id: 'today', title: all(shared('status.title')) }, ...spec.chapters.map((chapter) => ({ id: chapter.id, title: all(key(`${chapter.id}.title`)) }))].map((item, index) => (
                <li key={item.id}>
                  <a href={`#${item.id}`}>
                    <span className="ed-mono">{index + 1}</span>
                    {item.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </section>

      <Section id="today" className="ed-sx-today" labelledBy="today-head">
        <div className="ed-sx-today-side">
          <Head id="today-head">{all(shared('status.title'))}</Head>
          <Lede className="ed-sx-today-lede">
            <p>{all(key('status.lede'))}</p>
          </Lede>
        </div>
        <table className="ed-sx-ledger">
          <thead>
            <tr>
              <th scope="col">{all(shared('status.cols.what'))}</th>
              <th scope="col">{all(shared('status.cols.status'))}</th>
            </tr>
          </thead>
          <tbody>
            {spec.ledger.map((row) => (
              <tr key={row.key}>
                <td>{plain(all as never, key(`status.rows.${row.key}`), counts)}</td>
                <td className="ed-sx-ledger-status">
                  <LedgerWord status={row.status} label={all(shared(`status.words.${row.status}`))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="ed-sx-counted">{all(shared('status.counted'))}</p>
      </Section>

      <Section id="who" className="ed-files ed-rwho" labelledBy="who-head">
        <Head id="who-head">{all(shared('who.title'))}</Head>
        <Notes scope={scope} notes={[{ n: '1', text: say(all, key('who.notes.n1'), scope) }]} />
        <Lede>
          <p>{say(all, key('who.p1'), scope)}</p>
        </Lede>
      </Section>

      {spec.chapters.map((chapter) => (
        <Section key={chapter.id} id={chapter.id} className={`ed-ch ed-sx-ch ed-sx-${sector}-${chapter.id}`} labelledBy={`${chapter.id}-head`}>
          <Head id={`${chapter.id}-head`}>{all(key(`${chapter.id}.title`))}</Head>
          <div className="ed-ch-rule">
            <p className="ed-ch-law">{say(all, key(`${chapter.id}.rule`), scope)}</p>
            <Notes scope={scope} notes={chapter.notes.map((n) => ({ n, text: say(all, key(`${chapter.id}.notes.n${n}`), scope) }))} />
          </div>
          <Lede className="ed-ch-does">
            <p>{all(key(`${chapter.id}.does`))}</p>
          </Lede>
          <SectorDrawing sector={sector} chapter={chapter.id} />
        </Section>
      ))}

      <Section id="talk" className="ed-talk ed-sx-talk" labelledBy="talk-head">
        <Head id="talk-head" size="xl">
          {all(shared('closing.title'))}
        </Head>
        <Body>
          <p>{all(key('closing.body'))}</p>
          {guide !== undefined && guideTitle !== null ? (
            <p className="ed-sx-guide" data-testid="sector-guide">
              {all(shared('closing.guide'))} <TextLink href={`${ROUTES.guides}/${guide.slug}`}>{guideTitle}</TextLink>
            </p>
          ) : null}
          <div className="ed-sx-actions">
            <Button href={ROUTES.walkthrough}>{all(shared('closing.walkthrough'))}</Button>
            <Button href={`${ROUTES.comingNext}#${spec.anchor}`} variant="line">
              {all(shared('closing.notify'))}
            </Button>
          </div>
        </Body>
      </Section>
    </>
  )
}
