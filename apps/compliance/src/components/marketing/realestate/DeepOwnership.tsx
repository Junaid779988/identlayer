/**
 * Chapter 2's drawing (DIRECTION.md, section 10.2): a buyer three companies
 * deep, with a nominee. Deeper than the home page's chain, and drawn as its
 * own picture: three people on the left, their shares as large numerals, the
 * nominee as the layer between one of them and the holding company. The
 * person under 25% is drawn in Ink 2 on a thinner rule.
 *
 * A wide drawing for 12 columns and its own tall drawing for phones.
 * Coordinates are the drawing's own geometry (viewBox units).
 */
import { getTranslations } from 'next-intl/server'
import { plain } from '../site/rich'
import { Label } from '../site/type'
import { ANOTHER_BUYER, OWNER_THRESHOLD, RE_WORDS } from './words'

const INK = 'var(--ink)'
const INK_2 = 'var(--ink-2)'
const SANS = 'var(--font-sans)'
const MONO = 'var(--font-mono)'

export async function DeepOwnership() {
  const t = await getTranslations('marketing.realEstate.owners')
  const [three, four, five] = ANOTHER_BUYER.owners
  const alt = plain(t, 'alt', RE_WORDS)
  const status = (share: number, via: string) => (share < OWNER_THRESHOLD ? t('below') : via === 'nominee' ? t('behind') : t('owner'))
  /* On the phone a status runs to two lines, broken after its comma. */
  const lines = (text: string): [string, string] => {
    const at = text.indexOf(', ')
    return at < 0 ? [text, ''] : [text.slice(0, at + 1), text.slice(at + 2)]
  }
  const [belowA, belowB] = lines(t('below'))
  const [threeA, threeB] = lines(status(three.share, three.via))
  return (
    <figure className="ed-rfig ed-rfig-owners">
      <Label>{t('label')}</Label>
      <div className="ed-drawing ed-rdraw">
        <svg className="ed-wide" viewBox="0 0 1344 570" role="img" aria-label={alt} fontFamily={SANS}>
          <g fill="none" stroke={INK} strokeWidth="1.5">
            <path d="M300 91.5 H404" strokeDasharray="6 6" />
            <path d="M664 91.5 H710 V284 H744" />
            <path d="M300 291.5 H680 V300 H744" />
            <path d="M300 481 H720 V316 H744" stroke={INK_2} />
            <path d="M990 301.5 H1062" />
          </g>
          <g fill={INK}>
            <path d="M412 91.5 l-9 -5 v10z M752 284 l-9 -5 v10z M752 300 l-9 -5 v10z M1070 301.5 l-9 -5 v10z" />
            <path d="M752 316 l-9 -5 v10z" fill={INK_2} />
          </g>
          <text x="352" y="78" fontSize="14" fill={INK_2} fontFamily={MONO} textAnchor="middle">
            {t('holdsFor')}
          </text>
          <g fontWeight="250" letterSpacing="-3">
            <text x="300" y="72" fontSize="88" textAnchor="end" fill={INK}>{`${three.share}%`}</text>
            <text x="300" y="272" fontSize="88" textAnchor="end" fill={INK}>{`${four.share}%`}</text>
            <text x="300" y="462" fontSize="88" textAnchor="end" fill={INK_2}>{`${five.share}%`}</text>
            <text x="1030" y="282" fontSize="48" textAnchor="middle" fill={INK} letterSpacing="-1.5">{`${ANOTHER_BUYER.buyerShare}%`}</text>
          </g>
          <g fill={INK}>
            <rect x="0" y="90" width="300" height="3" />
            <text x="0" y="130" fontSize="27" fontWeight="380" letterSpacing="-.5">{three.name}</text>
            <text x="0" y="158" fontSize="14" fill={INK_2} fontFamily={MONO}>{status(three.share, three.via)}</text>

            <rect x="420" y="90" width="244" height="3" />
            <text x="420" y="130" fontSize="27" fontWeight="380" letterSpacing="-.5">{ANOTHER_BUYER.nominee}</text>
            <text x="420" y="158" fontSize="14" fill={INK_2} fontFamily={MONO}>{t('nomineeRole')}</text>

            <rect x="0" y="290" width="300" height="3" />
            <text x="0" y="330" fontSize="27" fontWeight="380" letterSpacing="-.5">{four.name}</text>
            <text x="0" y="358" fontSize="14" fill={INK_2} fontFamily={MONO}>{status(four.share, four.via)}</text>

            <rect x="0" y="480" width="300" height="1.5" fill={INK_2} />
            <text x="0" y="520" fontSize="27" fontWeight="380" letterSpacing="-.5" fill={INK_2}>{five.name}</text>
            <text x="0" y="548" fontSize="14" fill={INK_2} fontFamily={MONO}>{status(five.share, five.via)}</text>

            <rect x="760" y="300" width="230" height="3" />
            <text x="760" y="340" fontSize="27" fontWeight="380" letterSpacing="-.5">{ANOTHER_BUYER.capital}</text>
            <text x="760" y="368" fontSize="14" fill={INK_2} fontFamily={MONO}>{t('holdingRole')}</text>

            <rect x="1086" y="300" width="258" height="3" />
            <text x="1086" y="340" fontSize="27" fontWeight="380" letterSpacing="-.5">{ANOTHER_BUYER.buyer}</text>
            <text x="1086" y="368" fontSize="14" fill={INK_2} fontFamily={MONO}>{t('buyerRole')}</text>
          </g>
        </svg>

        <svg className="ed-tall" viewBox="0 0 350 690" role="img" aria-label={alt} fontFamily={SANS}>
          <g fill="none" stroke={INK} strokeWidth="1.5">
            <path d="M60 72 V112" strokeDasharray="5 5" />
            <path d="M10 125 V470 M10 125 H24 M10 258 H22" />
            <path d="M10 358 H22" stroke={INK_2} />
            <path d="M165 548 V598" />
          </g>
          <g fill={INK}>
            <path d="M60 120 l-5 -9 h10z M10 478 l-5 -9 h10z M165 606 l-5 -9 h10z" />
          </g>
          <text x="70" y="98" fontSize="11" fill={INK_2} fontFamily={MONO}>{t('holdsFor')}</text>
          <g fontWeight="250" letterSpacing="-2" fontSize="52">
            <text x="28" y="56" fill={INK}>{`${three.share}%`}</text>
            <text x="28" y="276" fill={INK}>{`${four.share}%`}</text>
            <text x="28" y="376" fill={INK_2}>{`${five.share}%`}</text>
            <text x="180" y="588" fontSize="36" fill={INK}>{`${ANOTHER_BUYER.buyerShare}%`}</text>
          </g>
          <g fill={INK}>
            <text x="140" y="32" fontSize="18" fontWeight="400">{three.name}</text>
            <text x="140" y="54" fontSize="11" fill={INK_2} fontFamily={MONO}>{threeA}</text>
            <text x="140" y="70" fontSize="11" fill={INK_2} fontFamily={MONO}>{threeB}</text>

            <rect x="28" y="124" width="302" height="2" />
            <text x="28" y="154" fontSize="20" fontWeight="380">{ANOTHER_BUYER.nominee}</text>
            <text x="28" y="176" fontSize="11" fill={INK_2} fontFamily={MONO}>{t('nomineeRole')}</text>

            <text x="140" y="252" fontSize="18" fontWeight="400">{four.name}</text>
            <text x="140" y="274" fontSize="11" fill={INK_2} fontFamily={MONO}>{status(four.share, four.via)}</text>

            <text x="140" y="352" fontSize="18" fontWeight="400" fill={INK_2}>{five.name}</text>
            <text x="140" y="374" fontSize="11" fill={INK_2} fontFamily={MONO}>{belowA}</text>
            <text x="140" y="390" fontSize="11" fill={INK_2} fontFamily={MONO}>{belowB}</text>

            <rect x="0" y="486" width="330" height="3" />
            <text x="0" y="516" fontSize="20" fontWeight="380">{ANOTHER_BUYER.capital}</text>
            <text x="0" y="536" fontSize="11" fill={INK_2} fontFamily={MONO}>{t('holdingRole')}</text>

            <rect x="0" y="616" width="330" height="3" />
            <text x="0" y="646" fontSize="20" fontWeight="380">{ANOTHER_BUYER.buyer}</text>
            <text x="0" y="666" fontSize="11" fill={INK_2} fontFamily={MONO}>{t('buyerRole')}</text>
          </g>
        </svg>
      </div>
    </figure>
  )
}
