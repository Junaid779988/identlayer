/**
 * The logo, drawn on its construction grid (docs/brand/BRAND.md).
 *
 * The 64 unit grid in modules of 4, then the sheet's outline draws, the
 * sheet fills, the tab rises out of it the way every index tab on the site
 * rises, and the three parts are numbered. The geometry is the brand's own:
 * the paths come from LOGO_MARK, split into the tab and the sheet, and the
 * marked regions use the numbers in BRAND.md (tab 16 to 28 by 0 to 12, slot
 * 16 to 28 by 16 to 48, sheet 8 to 56 by 16 to 64).
 *
 * Server component. It moves only once its Reveal is in view, with script
 * and without reduced motion (pages.css); otherwise it is drawn finished.
 */
import { LOGO_MARK } from '@identlayer/ui/logo-paths'
import { getTranslations } from 'next-intl/server'
import type { CSSProperties } from 'react'
import { Reveal } from '../motion/Reveal'

/* LOGO_MARK is two shapes: the tab, then the sheet with its slot. */
const [TAB = '', SHEET = ''] = LOGO_MARK.split(/(?=M)/)

const GRID = Array.from({ length: 17 }, (_, index) => index * 4)

const CALLOUTS = [
  { key: 'tab', x: 22, y: 6 },
  { key: 'sheet', x: 44, y: 44 },
  { key: 'slot', x: 22, y: 32 },
] as const

export async function MarkConstruction() {
  const t = await getTranslations('marketing.about.name')
  return (
    <Reveal step={1} className="mk-ab-fig">
      <figure className="mk-ab-figure">
        <div className="mk-ab-drawing" role="img" aria-label={t('alt')}>
          <svg viewBox="-6 -6 76 76" aria-hidden className="mk-ab-svg">
            <g className="mk-ab-grid">
              {GRID.map((at, index) => (
                <line key={`v${at}`} x1={at} y1={0} x2={at} y2={64} className={at % 16 === 0 ? 'is-major' : undefined} style={{ '--i': index } as CSSProperties} />
              ))}
              {GRID.map((at, index) => (
                <line key={`h${at}`} x1={0} y1={at} x2={64} y2={at} className={at % 16 === 0 ? 'is-major' : undefined} style={{ '--i': index } as CSSProperties} />
              ))}
            </g>
            {/* The regions BRAND.md names, as dashed construction boxes. */}
            <g className="mk-ab-regions">
              <rect x={16} y={0} width={12} height={12} rx={0.5} />
              <rect x={16} y={16} width={12} height={32} rx={0.5} />
            </g>
            <g className="mk-ab-mark">
              <path d={SHEET} className="mk-ab-sheet-fill" />
              <path d={SHEET} pathLength={1} className="mk-ab-sheet-line" />
              <clipPath id="mk-ab-tab-clip">
                <rect x={0} y={-10} width={64} height={22} />
              </clipPath>
              <g className="mk-ab-tab" clipPath="url(#mk-ab-tab-clip)">
                <path d={TAB} className="mk-ab-tab-fill" />
              </g>
            </g>
            {/* Dimensions along the top and the left: 48 wide, 64 tall. */}
            <g className="mk-ab-dims">
              <path d="M8 -3.5H56M8 -4.75V-2.25M56 -4.75V-2.25" />
              <path d="M-3.5 0V64M-4.75 0H-2.25M-4.75 64H-2.25" />
              <text x={32} y={-4.6}>
                48
              </text>
              <text x={-4.6} y={32} transform="rotate(-90 -4.6 32)">
                64
              </text>
            </g>
            <g className="mk-ab-callouts">
              {CALLOUTS.map((callout, index) => (
                <g key={callout.key} style={{ '--i': index } as CSSProperties} className="mk-ab-callout">
                  <circle cx={callout.x} cy={callout.y} r={3.4} />
                  <text x={callout.x} y={callout.y + 1.15}>
                    {index + 1}
                  </text>
                </g>
              ))}
            </g>
          </svg>
        </div>
        <figcaption className="mk-ab-legend">
          <ol>
            {CALLOUTS.map((callout, index) => (
              <li key={callout.key} style={{ '--i': index } as CSSProperties}>
                <span className="mk-ab-legend-n" aria-hidden>
                  {index + 1}
                </span>
                <span>
                  <b>{t(callout.key)}</b>
                  <span>{t(`${callout.key}Note`)}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mk-ab-grid-note">{t('grid')}</p>
        </figcaption>
      </figure>
    </Reveal>
  )
}
