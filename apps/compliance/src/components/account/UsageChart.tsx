'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'

export type UsageChartMonth = { month: string; label: string; verifications: number; screenings: number }

/**
 * Identity checks and screenings per month (admin usage page). Recharts,
 * coloured from the design tokens (brief 10: "Recharts, coloured from the
 * tokens"). Two series of one unit on one axis, so a grouped column chart:
 *  - categorical slots in a fixed order: cobalt-600 for identity checks,
 *    lagoon-500 for screenings; checked with the dataviz palette validator
 *    (light surface #ffffff: lightness, chroma, CVD separation deutan 24.5,
 *    normal vision 28.1, contrast all pass);
 *  - columns at most 24px wide, 4px rounded ends square at the baseline, a 2px
 *    surface gap between the pair; hairline solid grid in `line`;
 *  - text in ink tokens only, identity from the swatch beside it (legend);
 *  - a tooltip per month on hover. For a screen reader the chart is one
 *    image with a written summary (role="img"), and every figure is in the
 *    table beside it, which is also the keyboard's way to the numbers, so
 *    Recharts' accessibilityLayer is off (focusable marks inside an image
 *    would be unreachable by name).
 * The product has no dark mode, so there is no dark palette to select.
 */
const SERIES = [
  { key: 'verifications', colour: 'var(--cobalt-600)' },
  { key: 'screenings', colour: 'var(--lagoon-500)' },
] as const

const number = new Intl.NumberFormat('en-AE')

function Legend({ names }: { names: Record<(typeof SERIES)[number]['key'], string> }) {
  return (
    <ul className="flex flex-wrap gap-4" aria-hidden>
      {SERIES.map((series) => (
        <li key={series.key} className="inline-flex items-center gap-2 text-caption text-ink-2">
          <span className="inline-block size-3 rounded-full" style={{ background: series.colour }} />
          {names[series.key]}
        </li>
      ))}
    </ul>
  )
}

function Tip({ active, payload, label, names }: Pick<TooltipContentProps<ValueType, NameType>, 'active' | 'payload' | 'label'> & { names: Record<string, string> }) {
  if (active !== true || payload === undefined || payload.length === 0) return null
  return (
    <div className="flex flex-col gap-1 rounded-floating border border-line bg-canvas p-3 shadow-floating">
      <p className="text-label text-ink">{label}</p>
      {payload.map((item) => (
        <p key={String(item.dataKey)} className="inline-flex items-center gap-2 text-caption text-ink-2">
          <span className="inline-block size-3 rounded-full" style={{ background: item.color }} />
          {names[String(item.dataKey)]}
          <span className="font-mono text-ink tabular-nums">{number.format(Number(item.value ?? 0))}</span>
        </p>
      ))}
    </div>
  )
}

export function UsageChart({ months, summary, names }: { months: readonly UsageChartMonth[]; summary: string; names: Record<'verifications' | 'screenings', string> }) {
  return (
    <figure className="flex flex-col gap-4" data-testid="usage-chart">
      <Legend names={names} />
      <div role="img" aria-label={summary} className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={[...months]} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="30%" accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--line)" strokeWidth={1} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--line)' }} tick={{ fill: 'var(--ink-2)', fontSize: 12 }} interval={0} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tick={{ fill: 'var(--ink-2)', fontSize: 12 }} tickFormatter={(value: number) => number.format(value)} />
            <Tooltip cursor={{ fill: 'var(--mist)' }} content={(props) => <Tip active={props.active} payload={props.payload} label={props.label} names={names} />} isAnimationActive={false} />
            {SERIES.map((series) => (
              <Bar key={series.key} dataKey={series.key} name={names[series.key]} fill={series.colour} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  )
}
