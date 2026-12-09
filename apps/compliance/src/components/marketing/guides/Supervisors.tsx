/**
 * The supervisor guide's drawing: where the trade licence was issued, and the
 * supervisor it leads to (DG-001, GA-002), with the Ministry's route on to the
 * Financial Intelligence Unit through goAML (DG-274). A wide drawing, and its
 * own tall drawing for phones.
 */
import { getTranslations } from 'next-intl/server'
import { plain } from '../site/rich'
import { Figure } from './Figure'
import { GUIDE_WORDS } from './guides'

const INK = 'var(--ink)'
const INK_2 = 'var(--ink-2)'
const LINE = 'var(--line)'
const MONO = 'var(--font-mono)'

function Arrow({ id }: { id: string }) {
  return (
    <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
      <path d="M0 0L10 5L0 10z" fill={INK} />
    </marker>
  )
}

export async function Supervisors() {
  const t = await getTranslations('marketing.guides.items.supervisor.drawing')
  const w = (key: string) => plain(t, key as never, GUIDE_WORDS)
  /* The Ministry's name, broken where it reads well on two lines. */
  const moetHead = w('moetOne')
  const moetTail = w('moetTwo')
  return (
    <Figure label={w('label')} alt={w('alt')} className="ed-gfig-sup">
      <svg className="ed-wide" viewBox="0 0 1344 520" fontFamily="var(--font-sans)">
        <defs>
          <Arrow id="sup-a" />
        </defs>
        <text x="0" y="20" fontSize="13" fontFamily={MONO} fill={INK_2}>{w('from')}</text>
        <text x="780" y="20" fontSize="13" fontFamily={MONO} fill={INK_2}>{w('to')}</text>
        <path d="M0 40.5H1344" stroke={INK} />
        {/* Covered: mainland and commercial free zones, bracketed into the Ministry. */}
        <text x="0" y="124" fontSize="39" fontWeight="300" letterSpacing="-0.02em" fill={INK}>{w('mainland')}</text>
        <text x="0" y="214" fontSize="39" fontWeight="300" letterSpacing="-0.02em" fill={INK}>{w('cfz')}</text>
        <path d="M520 110.5H640M520 200.5H640M640.5 110V201M640 155.5H756" stroke={INK} strokeWidth="1.5" fill="none" markerEnd="url(#sup-a)" />
        <text x="780" y="140" fontSize="39" fontWeight="300" letterSpacing="-0.02em" fill={INK}>{moetHead}</text>
        <text x="780" y="186" fontSize="39" fontWeight="300" letterSpacing="-0.02em" fill={INK}>{moetTail}</text>
        <path d="M790.5 206V244" stroke={INK} strokeWidth="1.5" markerEnd="url(#sup-a)" />
        <text x="812" y="244" fontSize="17" fill={INK}>{w('goaml')}</text>
        <text x="1344" y="72" fontSize="13" fontFamily={MONO} fill={INK} textAnchor="end">{w('covered')}</text>
        {/* Outside: the two financial free zones. */}
        <path d="M0 290.5H1344" stroke={LINE} />
        <text x="1344" y="322" fontSize="13" fontFamily={MONO} fill={INK_2} textAnchor="end">{w('outside')}</text>
        <text x="0" y="384" fontSize="39" fontWeight="300" letterSpacing="-0.02em" fill={INK_2}>{w('difc')}</text>
        <text x="0" y="474" fontSize="39" fontWeight="300" letterSpacing="-0.02em" fill={INK_2}>{w('adgm')}</text>
        <path d="M520 370.5H756" stroke={INK} strokeWidth="1.5" markerEnd="url(#sup-a)" />
        <path d="M520 460.5H756" stroke={INK} strokeWidth="1.5" markerEnd="url(#sup-a)" />
        <text x="780" y="384" fontSize="39" fontWeight="300" letterSpacing="-0.02em" fill={INK_2}>{w('dfsa')}</text>
        <text x="780" y="474" fontSize="39" fontWeight="300" letterSpacing="-0.02em" fill={INK_2}>{w('fsra')}</text>
      </svg>
      <svg className="ed-tall" viewBox="0 0 350 560" fontFamily="var(--font-sans)">
        <defs>
          <Arrow id="sup-b" />
        </defs>
        <text x="0" y="14" fontSize="12" fontFamily={MONO} fill={INK_2}>{w('from')}</text>
        <path d="M0 28.5H350" stroke={INK} />
        <text x="0" y="68" fontSize="22" fontWeight="300" fill={INK}>{w('mainland')}</text>
        <text x="0" y="108" fontSize="22" fontWeight="300" fill={INK}>{w('cfz')}</text>
        <path d="M270 60.5H300M270 100.5H300M300.5 60V101M300 80.5H320M320.5 80V140" stroke={INK} strokeWidth="1.5" fill="none" markerEnd="url(#sup-b)" />
        <text x="0" y="146" fontSize="12" fontFamily={MONO} fill={INK_2}>{w('to')}</text>
        <text x="0" y="180" fontSize="26" fontWeight="300" fill={INK}>{moetHead}</text>
        <text x="0" y="212" fontSize="26" fontWeight="300" fill={INK}>{moetTail}</text>
        <path d="M10.5 228V258" stroke={INK} strokeWidth="1.5" markerEnd="url(#sup-b)" />
        <text x="28" y="258" fontSize="15" fill={INK}>{w('goaml')}</text>
        <text x="0" y="296" fontSize="12" fontFamily={MONO} fill={INK}>{w('covered')}</text>
        <path d="M0 330.5H350" stroke={LINE} />
        <text x="0" y="360" fontSize="12" fontFamily={MONO} fill={INK_2}>{w('outside')}</text>
        <text x="0" y="410" fontSize="22" fontWeight="300" fill={INK_2}>{w('difc')}</text>
        <path d="M150 402.5H226" stroke={INK} strokeWidth="1.5" markerEnd="url(#sup-b)" />
        <text x="244" y="410" fontSize="22" fontWeight="300" fill={INK_2}>{w('dfsa')}</text>
        <text x="0" y="470" fontSize="22" fontWeight="300" fill={INK_2}>{w('adgm')}</text>
        <path d="M150 462.5H226" stroke={INK} strokeWidth="1.5" markerEnd="url(#sup-b)" />
        <text x="244" y="470" fontSize="22" fontWeight="300" fill={INK_2}>{w('fsra')}</text>
      </svg>
    </Figure>
  )
}
