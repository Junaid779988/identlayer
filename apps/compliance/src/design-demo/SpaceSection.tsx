import { cx } from '@identlayer/ui'
import type { Messages } from './messages'
import { Mono, Section, Sub } from './parts'
import { RADII, SPACE_STEPS } from './tokens'

const radius: Record<(typeof RADII)[number]['token'], string> = {
  evidence: 'rounded-evidence',
  row: 'rounded-row',
  floating: 'rounded-floating',
  index: 'rounded-index',
  summary: 'rounded-summary',
  tab: 'rounded-t-tab',
  control: 'rounded-control',
}

/* Each shape takes roughly the proportions of the thing it rounds. */
const shape: Record<(typeof RADII)[number]['token'], string> = {
  evidence: 'h-16 w-32',
  row: 'h-12 w-40',
  floating: 'h-24 w-32',
  index: 'h-24 w-40',
  summary: 'h-24 w-32',
  tab: 'h-6 w-24',
  control: 'h-12 w-32',
}

export function SpaceSection({ t }: { t: Messages }) {
  return (
    <Section id="space" title={t.space.title} intro={t.space.intro}>
      <div className="grid grid-cols-1 gap-x-6 gap-y-12 lg:grid-cols-12">
        <Sub title={t.space.scale} className="lg:col-span-5">
          <ol className="flex flex-col gap-3">
            {SPACE_STEPS.map((step) => (
              <li key={step} className="flex items-center gap-4">
                <span className="w-8 shrink-0 text-end text-label font-normal text-ink-2">
                  <Mono>{step}</Mono>
                </span>
                <span aria-hidden className="h-3 rounded-[2px] bg-ink-3" style={{ inlineSize: step }} />
              </li>
            ))}
          </ol>
        </Sub>
        <Sub title={t.space.layout} className="lg:col-span-7">
          <dl className="flex flex-col gap-4">
            {t.space.facts.map((fact) => (
              <div key={fact.term} className="flex flex-col sm:flex-row sm:gap-6">
                <dt className="text-label text-ink sm:w-64 sm:shrink-0">{fact.term}</dt>
                <dd className="text-label font-normal text-ink-2">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </Sub>
      </div>
      <Sub title={t.space.radius}>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-8">
          {RADII.map((item) => (
            <div key={item.token} className="flex min-w-0 flex-col gap-2">
              <div className={cx('max-w-full border border-ink-3 bg-canvas', radius[item.token], shape[item.token])} />
              <div className="flex flex-col items-start">
                <Mono className="text-label text-ink">{item.px}</Mono>
                <span className="text-caption font-normal text-ink-2">{t.space.radii[item.token]}</span>
              </div>
            </div>
          ))}
        </div>
      </Sub>
    </Section>
  )
}
