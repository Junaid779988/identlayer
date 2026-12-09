/**
 * The ownership chain on the home page (DIRECTION.md, section 10.1, item 4):
 * two people, a holding company, the buyer, the unit, drawn in 1.5 px ink
 * lines with filled arrowheads and the shares as large numerals. A wide
 * drawing across 12 columns and its own tall drawing for phones, never a
 * scaled-down copy of the wide one.
 *
 * Coordinates are the drawing's own geometry (viewBox units).
 */
const INK = 'var(--ink)'
const INK_2 = 'var(--ink-2)'
const SANS = 'var(--font-sans)'
const MONO = 'var(--font-mono)'

type Words = { alt: string; person: string; identified: string; holdingRole: string; buyerRole: string; unit: string; building: string; ownerOne: string; ownerTwo: string; holding: string; buyer: string; shares: [string, string, string] }

export function Ownership({ words: w }: { words: Words }) {
  return (
    <div className="ed-drawing">
      <svg className="ed-wide" viewBox="0 0 1344 470" role="img" aria-label={w.alt} fontFamily={SANS}>
        <g fill="none" stroke={INK} strokeWidth="1.5">
          <path d="M300 92 H420 V214 H530" />
          <path d="M300 372 H420 V246 H530" />
          <path d="M796 230 H866" />
          <path d="M1136 230 H1186" />
        </g>
        <g fill={INK}>
          <path d="M530 214 l-9 -5 v10z M530 246 l-9 -5 v10z M866 230 l-9 -5 v10z M1186 230 l-9 -5 v10z" />
        </g>
        <g fontWeight="250" fill={INK}>
          <text x="300" y="70" fontSize="104" textAnchor="end" letterSpacing="-4">
            {w.shares[0]}
          </text>
          <text x="300" y="350" fontSize="104" textAnchor="end" letterSpacing="-4">
            {w.shares[1]}
          </text>
          <text x="831" y="206" fontSize="56" textAnchor="middle" letterSpacing="-2">
            {w.shares[2]}
          </text>
        </g>
        <g fill={INK}>
          <rect x="0" y="92" width="300" height="3" />
          <text x="0" y="132" fontSize="27" fontWeight="380" letterSpacing="-.5">
            {w.ownerOne}
          </text>
          <text x="0" y="160" fontSize="14" fill={INK_2} fontFamily={MONO}>
            {w.person}
          </text>
          <rect x="0" y="372" width="300" height="3" />
          <text x="0" y="412" fontSize="27" fontWeight="380" letterSpacing="-.5">
            {w.ownerTwo}
          </text>
          <text x="0" y="440" fontSize="14" fill={INK_2} fontFamily={MONO}>
            {w.person}
          </text>
          <rect x="546" y="229" width="236" height="3" />
          <text x="546" y="270" fontSize="27" fontWeight="380" letterSpacing="-.5">
            {w.holding}
          </text>
          <text x="546" y="298" fontSize="14" fill={INK_2} fontFamily={MONO}>
            {w.holdingRole}
          </text>
          <rect x="882" y="229" width="240" height="3" />
          <text x="882" y="270" fontSize="27" fontWeight="380" letterSpacing="-.5">
            {w.buyer}
          </text>
          <text x="882" y="298" fontSize="14" fill={INK_2} fontFamily={MONO}>
            {w.buyerRole}
          </text>
          <rect x="1202" y="229" width="142" height="3" />
          <text x="1202" y="270" fontSize="27" fontWeight="380" letterSpacing="-.5">
            {w.unit}
          </text>
          <text x="1202" y="298" fontSize="14" fill={INK_2} fontFamily={MONO}>
            {w.building}
          </text>
        </g>
      </svg>
      <svg className="ed-tall" viewBox="0 0 350 640" role="img" aria-label={w.alt} fontFamily={SANS}>
        <g fill="none" stroke={INK} strokeWidth="1.5">
          <path d="M80 112 V190 H170 V236" />
          <path d="M260 112 V190 H180 V236" />
          <path d="M175 330 V400" />
          <path d="M175 494 V540" />
        </g>
        <g fill={INK}>
          <path d="M170 236 l-5 -9 h10z M180 236 l-5 -9 h10z M175 400 l-5 -9 h10z M175 540 l-5 -9 h10z" />
        </g>
        <g fill={INK}>
          <text x="0" y="48" fontSize="56" fontWeight="250" letterSpacing="-2">
            {w.shares[0]}
          </text>
          <text x="190" y="48" fontSize="56" fontWeight="250" letterSpacing="-2">
            {w.shares[1]}
          </text>
          <text x="0" y="78" fontSize="18" fontWeight="400">
            {w.ownerOne}
          </text>
          <text x="190" y="78" fontSize="18" fontWeight="400">
            {w.ownerTwo}
          </text>
          <text x="0" y="100" fontSize="12" fill={INK_2} fontFamily={MONO}>
            {w.identified}
          </text>
          <text x="190" y="100" fontSize="12" fill={INK_2} fontFamily={MONO}>
            {w.identified}
          </text>
          <rect x="60" y="250" width="230" height="3" />
          <text x="175" y="286" fontSize="22" fontWeight="380" textAnchor="middle">
            {w.holding}
          </text>
          <text x="175" y="310" fontSize="12" fill={INK_2} fontFamily={MONO} textAnchor="middle">
            {w.holdingRole}
          </text>
          <text x="190" y="372" fontSize="36" fontWeight="250">
            {w.shares[2]}
          </text>
          <rect x="60" y="414" width="230" height="3" />
          <text x="175" y="450" fontSize="22" fontWeight="380" textAnchor="middle">
            {w.buyer}
          </text>
          <text x="175" y="474" fontSize="12" fill={INK_2} fontFamily={MONO} textAnchor="middle">
            {w.buyerRole}
          </text>
          <rect x="60" y="554" width="230" height="3" />
          <text x="175" y="590" fontSize="22" fontWeight="380" textAnchor="middle">
            {w.unit}
          </text>
          <text x="175" y="614" fontSize="12" fill={INK_2} fontFamily={MONO} textAnchor="middle">
            {w.building}
          </text>
        </g>
      </svg>
    </div>
  )
}
