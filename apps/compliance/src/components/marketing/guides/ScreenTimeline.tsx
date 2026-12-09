/**
 * The screening guide's drawing: one business relationship as a line, and the
 * lists as a second line under it. Names are screened before the relationship
 * and before the first transaction (RE-052, TF-017), and again each time a
 * list changes (TF-015). The changes fall where they fall: nothing on the
 * drawing is placed by the calendar, because no document sets an interval.
 */
import { getTranslations } from 'next-intl/server'
import { plain } from '../site/rich'
import { Figure } from './Figure'
import { GUIDE_WORDS } from './guides'

const INK = 'var(--ink)'
const INK_2 = 'var(--ink-2)'
const MONO = 'var(--font-mono)'

/** Where things sit on the wide drawing, in its own units (1344 across). */
const MILESTONES = [
  { key: 'before', x: 120 },
  { key: 'deal', x: 500 },
  { key: 'transfer', x: 880 },
  { key: 'after', x: 1220 },
] as const
const FIRST = [120, 500]
const CHANGES = [310, 700, 1060]

export async function ScreenTimeline() {
  const t = await getTranslations('marketing.guides.items.screening.drawing')
  const w = (key: string) => plain(t, key as never, GUIDE_WORDS)
  const MAIN = 56
  const LISTS = 216
  return (
    <Figure label={w('label')} alt={w('alt')} className="ed-gfig-screen">
      <svg className="ed-wide" viewBox="0 0 1344 316" fontFamily="var(--font-sans)">
        <defs>
          <marker id="scr-a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill={INK} />
          </marker>
        </defs>
        <path d={`M0 ${MAIN + 0.5}H1336`} stroke={INK} strokeWidth="1.5" markerEnd="url(#scr-a)" />
        {MILESTONES.map((m) => (
          <g key={m.key}>
            <path d={`M${m.x + 0.5} ${MAIN - 8}V${MAIN + 8}`} stroke={INK} strokeWidth="1.5" />
            <text x={m.x} y={MAIN + 40} fontSize="17" fill={INK} textAnchor="middle">{w(m.key)}</text>
          </g>
        ))}
        {FIRST.map((x) => (
          <g key={x}>
            <circle cx={x + 0.5} cy={MAIN + 0.5} r="9" fill={INK} />
            <text x={x} y={MAIN - 28} fontSize="13" fontFamily={MONO} fill={INK} textAnchor="middle">{w('screen')}</text>
          </g>
        ))}
        <path d={`M0 ${LISTS + 0.5}H1344`} stroke={INK_2} strokeDasharray="2 6" />
        {CHANGES.map((x) => (
          <g key={x}>
            <path d={`M${x} ${LISTS - 10}l10 10l-10 10l-10 -10z`} fill="var(--canvas)" stroke={INK} strokeWidth="1.5" />
            <text x={x} y={LISTS + 44} fontSize="15" fill={INK_2} textAnchor="middle">{w('change')}</text>
            <path d={`M${x + 0.5} ${LISTS - 14}V${MAIN + 16}`} stroke={INK} strokeWidth="1.5" strokeDasharray="4 4" markerEnd="url(#scr-a)" />
            <circle cx={x + 0.5} cy={MAIN + 0.5} r="9" fill="var(--canvas)" stroke={INK} strokeWidth="2" />
            <text x={x} y={MAIN - 28} fontSize="13" fontFamily={MONO} fill={INK} textAnchor="middle">{w('again')}</text>
          </g>
        ))}
      </svg>
      <svg className="ed-tall" viewBox="0 0 350 650" fontFamily="var(--font-sans)">
        <defs>
          <marker id="scr-b" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill={INK} />
          </marker>
        </defs>
        <path d="M80.5 10V640" stroke={INK} strokeWidth="1.5" markerEnd="url(#scr-b)" />
        <path d="M20.5 10V640" stroke={INK_2} strokeDasharray="2 6" />
        {[
          { y: 40, label: 'before', note: 'screen', kind: 'first' },
          { y: 130, label: 'deal', note: 'screen', kind: 'first' },
          { y: 220, label: 'change', note: 'again', kind: 'change' },
          { y: 320, label: 'transfer', note: '', kind: 'tick' },
          { y: 410, label: 'change', note: 'again', kind: 'change' },
          { y: 500, label: 'after', note: '', kind: 'tick' },
          { y: 590, label: 'change', note: 'again', kind: 'change' },
        ].map((row) => (
          <g key={`${row.y}`}>
            {row.kind === 'tick' ? <path d={`M72 ${row.y + 0.5}H89`} stroke={INK} strokeWidth="1.5" /> : null}
            {row.kind === 'first' ? <circle cx="80.5" cy={row.y + 0.5} r="8" fill={INK} /> : null}
            {row.kind === 'change' ? (
              <>
                <path d={`M20 ${row.y - 9}l9 9l-9 9l-9 -9z`} fill="var(--canvas)" stroke={INK} strokeWidth="1.5" />
                <path d={`M32 ${row.y + 0.5}H66`} stroke={INK} strokeWidth="1.5" strokeDasharray="4 4" markerEnd="url(#scr-b)" />
                <circle cx="80.5" cy={row.y + 0.5} r="8" fill="var(--canvas)" stroke={INK} strokeWidth="2" />
              </>
            ) : null}
            <text x="108" y={row.y + 6} fontSize="16" fill={row.kind === 'change' ? INK_2 : INK}>{w(row.label)}</text>
            {row.note ? <text x="108" y={row.y + 28} fontSize="12" fontFamily={MONO} fill={INK}>{w(row.note)}</text> : null}
          </g>
        ))}
      </svg>
      <p className="ed-gfig-cap">{w('noCalendar')}</p>
    </Figure>
  )
}
