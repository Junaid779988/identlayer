import { cx } from '@identlayer/ui'
import type { Messages } from './messages'
import { Mono, Section } from './parts'
import { TYPE_STYLES } from './tokens'

function Row({ name, meta, children }: { name: string; meta: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-2 lg:grid-cols-12 lg:items-baseline lg:gap-6">
      <div className="flex flex-col items-start lg:col-span-3">
        <span className="text-label text-ink">{name}</span>
        <Mono className="text-caption font-normal text-ink-2">{meta}</Mono>
      </div>
      <div className="min-w-0 lg:col-span-9">{children}</div>
    </div>
  )
}

export function TypeSection({ t }: { t: Messages }) {
  return (
    <Section id="type" title={t.type.title} intro={t.type.intro}>
      <div className="flex flex-col gap-8">
        {TYPE_STYLES.map((style) => {
          const role = t.type.role[style.key]
          return (
            <Row key={style.key} name={role.name} meta={`${style.size} / ${style.weight} / ${style.leading}`}>
              {/* The display size is for the marketing hero; on a phone it steps down as it does there. */}
              <p className={cx(style.key === 'display' ? 'text-page sm:text-display' : style.className, 'break-words text-ink')}>
                {role.sample}
              </p>
            </Row>
          )
        })}
        <Row name={t.type.figure.name} meta="49 / 600 / 1.1">
          <div className="flex items-baseline gap-4">
            <span className="text-figure text-ink tabular-nums">18</span>
            <span className="text-label font-normal text-ink-2">{t.type.figure.note}</span>
          </div>
        </Row>
        <Row name={t.type.mono.name} meta="IBM Plex Mono 14 / 400">
          <div className="flex flex-col items-start gap-1 text-label font-normal text-ink">
            <Mono>a91f03c2</Mono>
            <Mono>DEMO-784-1990-1234567-1</Mono>
            <Mono>AED 3,450,000</Mono>
            <span className="text-caption text-ink-2">{t.type.mono.note}</span>
          </div>
        </Row>
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-label font-normal text-ink-2">{t.type.measure}</p>
        <p className="text-label font-normal text-ink-2">{t.type.rules}</p>
      </div>
    </Section>
  )
}
