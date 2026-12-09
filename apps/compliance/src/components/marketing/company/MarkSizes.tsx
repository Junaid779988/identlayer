/**
 * The mark at 16, 64 and 256 px, side by side on one baseline
 * (docs/site/v2/DIRECTION.md, section 10.9). Drawn by the logo component
 * itself, so this is the mark as it ships: under 24 px it switches to the
 * drawing made on whole pixels. No construction grid, no dimension lines.
 */
import { Logo } from '@identlayer/ui'

const SIZES = [16, 64, 256] as const

/**
 * Where the ink sits inside each drawing's square box: the bar starts 10 of
 * 32 units in and stops 1 unit above the foot (5 of 16 and 1 px in the
 * 16 px drawing). Used to stand every mark on the same rule and to start
 * each caption under the ink rather than under the empty box.
 */
const inset = (size: number) => (size < 24 ? 5 : (size * 10) / 32)
const foot = (size: number) => (size < 24 ? 1 : size / 32)

export function MarkSizes({ alt, captions }: { alt: string; captions: readonly [string, string, string] }) {
  return (
    <figure className="ed-marks" role="img" aria-label={alt}>
      <div className="ed-marks-row" aria-hidden>
        {SIZES.map((size, index) => (
          <div key={size} data-size={size} style={{ marginBlockEnd: -foot(size) }}>
            <Logo variant="mark" tone="ink" size={size} title="" />
            <p className="ed-marks-cap-phone" style={{ paddingInlineStart: inset(size) }}>
              {captions[index]}
            </p>
          </div>
        ))}
      </div>
      <div className="ed-marks-caps" aria-hidden>
        {captions.map((caption, index) => (
          <span key={caption} style={{ paddingInlineStart: inset(SIZES[index] ?? 0) }}>
            {caption}
          </span>
        ))}
      </div>
    </figure>
  )
}
