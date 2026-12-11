import { Logo, cx, type LogoTone } from '@identlayer/ui'
import type { Messages } from './messages'
import { Grid, Section, Specimen, Sub } from './parts'

/**
 * The logo, lockup and mark, in its three tones (`Logo` in packages/ui; use
 * and construction in docs/brand/BRAND.md). `brand` and `ink` both draw in ink
 * on light surfaces; `white` is for ink or cobalt surfaces (BRAND.md "Files").
 */
const SURFACES: ReadonlyArray<{ key: keyof Messages['logo']['tone']; tone: LogoTone; face: string }> = [
  { key: 'brand', tone: 'brand', face: 'border border-line bg-canvas' },
  { key: 'ink', tone: 'ink', face: 'bg-mist ring-1 ring-line ring-inset' },
  { key: 'white', tone: 'white', face: 'bg-ink' },
  { key: 'whiteCobalt', tone: 'white', face: 'bg-cobalt-600' },
]

export function LogoSection({ t }: { t: Messages }) {
  const l = t.logo
  return (
    <Section id="logo" title={l.title} intro={l.intro}>
      <Sub title={l.lockup} note={l.lockupNote}>
        <Grid className="gap-y-6">
          {SURFACES.map((surface) => (
            <Specimen key={surface.key} label={l.tone[surface.key]} className="items-stretch lg:col-span-3">
              {/* Clear space: one x-height on every side of the wordmark (BRAND.md "Clear space"), here 32 px around a 40 px lockup. */}
              <div className={cx('flex items-center justify-center rounded-index p-8', surface.face)} data-tone={surface.tone} data-testid="logo-lockup">
                <Logo tone={surface.tone} size={40} />
              </div>
            </Specimen>
          ))}
        </Grid>
      </Sub>
      <Sub title={l.mark} note={l.markNote}>
        <Grid className="gap-y-6">
          {SURFACES.map((surface) => (
            <Specimen key={surface.key} label={l.tone[surface.key]} className="items-stretch lg:col-span-3">
              <div className={cx('flex items-end justify-center gap-6 rounded-index p-8', surface.face)} data-tone={surface.tone} data-testid="logo-mark">
                <Logo variant="mark" tone={surface.tone} size={48} />
                <Logo variant="mark" tone={surface.tone} size={24} title="" />
                <Logo variant="mark" tone={surface.tone} size={16} title="" />
              </div>
            </Specimen>
          ))}
        </Grid>
        <div className="flex max-w-reading flex-col gap-1">
          <p className="text-caption font-normal text-ink-2">{l.sizes}</p>
          <p className="text-label font-normal text-pretty text-ink-2">{l.clearSpace}</p>
        </div>
      </Sub>
    </Section>
  )
}
