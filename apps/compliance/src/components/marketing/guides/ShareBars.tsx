/**
 * The beneficial owner guide's drawing: four people behind one company buyer,
 * each with what they hold drawn against the 25% line (DG-177, DG-202). A
 * stake held through the family company is drawn as an outline beside the
 * stake held directly, so the drawing shows the two being added up. The
 * scale runs from 0 to 50%, which puts the line in the middle of each track.
 */
import type { CSSProperties } from 'react'
import { getTranslations } from 'next-intl/server'
import { formatNumber } from '@/i18n/format'
import { plain } from '../site/rich'
import { Figure, Mark } from './Figure'
import { GUIDE_WORDS, holding, OWNER_LINE, OWNERS_BUYER } from './guides'

const SCALE = 50

export async function ShareBars() {
  const t = await getTranslations('marketing.guides.items.owners.drawing')
  const w = (key: string, values: Record<string, string> = {}) => plain(t, key as never, { ...GUIDE_WORDS, ...values })
  const pct = (n: number) => `${(n / SCALE) * 100}%`
  return (
    <Figure label={w('label')} alt={w('alt')} className="ed-gfig-owners">
      <div className="ed-shares" style={{ '--line-at': pct(OWNER_LINE) } as CSSProperties}>
        <p className="ed-shares-line">{w('line')}</p>
        {OWNERS_BUYER.people.map((person) => {
          const h = holding(person)
          const owner = h.total >= OWNER_LINE
          const sum =
            h.direct && h.through
              ? w('sumBoth', { a: formatNumber(h.direct), b: formatNumber(person.ofFamily), c: formatNumber(OWNERS_BUYER.familyShare) })
              : h.through
                ? w('sumThrough', { b: formatNumber(person.ofFamily), c: formatNumber(OWNERS_BUYER.familyShare) })
                : w('sumDirect', { a: formatNumber(h.direct) })
          return (
            <div key={person.name} className={owner ? 'ed-share is-owner' : 'ed-share'}>
              <div className="ed-share-who">
                <p className="ed-share-name">{person.name}</p>
                <p className="ed-share-sum">{sum}</p>
              </div>
              <div className="ed-share-track">
                {h.direct ? <span className="ed-share-direct" style={{ inlineSize: pct(h.direct) }} /> : null}
                {h.through ? <span className="ed-share-through" style={{ inlineSize: pct(h.through) }} /> : null}
              </div>
              <p className="ed-share-total ed-num">
                {formatNumber(h.total)}
                <span>%</span>
              </p>
              <p className="ed-share-status">
                <Mark kind={owner ? 'yes' : 'no'} />
                {owner ? w('owner') : w('below')}
              </p>
            </div>
          )
        })}
        <p className="ed-shares-key">
          <span className="ed-key">
            <span className="ed-key-direct" />
            {w('direct')}
          </span>
          <span className="ed-key">
            <span className="ed-key-through" />
            {w('through')}
          </span>
        </p>
      </div>
    </Figure>
  )
}
