import { ICON_SIZE, cx, Link, StatusPill, type Status } from '@identlayer/ui'
import { BookOpenText, CircleHelp } from 'lucide-react'
import type { ReactNode } from 'react'
import type { SourceView } from '@/server/usecases'

/** Approval states and emergency states as statuses: always an icon and a label, never colour alone. */
export const APPROVAL_STATUS: Record<'none' | 'submitted' | 'returned' | 'approved', Status> = {
  none: 'hold',
  submitted: 'progress',
  returned: 'hold',
  approved: 'cleared',
}

export const EMERGENCY_STATUS: Record<'active' | 'read_only' | 'suspended', Status> = {
  active: 'cleared',
  read_only: 'hold',
  suspended: 'declined',
}

export function StatePill({ status, label, size = 'sm', testId }: { status: Status; label: string; size?: 'sm' | 'md'; testId?: string }) {
  return (
    <span data-testid={testId} className="inline-flex">
      <StatusPill status={status} label={label} size={size} />
    </span>
  )
}

/** A page section: a title, an optional line under it, and its content 16 below. Sections sit 64 apart on a page. */
export function Section({ id, title, description, action, children, className }: { id: string; title: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={`${id}-title`} className={cx('flex flex-col gap-4', className)}>
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="flex max-w-reading flex-col gap-1">
          <h2 id={`${id}-title`} className="text-card text-ink">
            {title}
          </h2>
          {description !== undefined ? <p className="text-body text-ink-2">{description}</p> : null}
        </div>
        {action !== undefined ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </section>
  )
}

/** Label and value pairs, in two columns from tablet width. */
export function Facts({ items, className, testId }: { items: readonly (readonly [string, ReactNode])[]; className?: string; testId?: string }) {
  return (
    <dl className={cx('grid gap-x-8 gap-y-4 sm:grid-cols-2', className)} data-testid={testId}>
      {items.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col gap-1">
          <dt className="text-caption text-ink-2">{label}</dt>
          <dd className="text-body break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Where a rule comes from: the document and its row, or "not confirmed" with its open question. */
export function SourceList({ sources, words }: { sources: readonly SourceView[]; words: { label: string; where: (section: string, page: string) => string; notConfirmed: (number: string) => string } }) {
  return (
    <ul className="flex flex-col gap-2" data-testid="rule-sources">
      {sources.map((source, index) =>
        source.kind === 'not_confirmed' ? (
          <li key={`unconfirmed-${index}`} className="flex items-start gap-2 text-caption font-normal text-ink-2" data-source="not-confirmed">
            <CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            <span>{words.notConfirmed(String(source.openQuestion))}</span>
          </li>
        ) : (
          <li key={source.requirementId} className="flex items-start gap-2 text-caption font-normal text-ink-2" data-source={source.requirementId}>
            <BookOpenText aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">
              {words.label}{' '}
              <Link href={source.url} inline target="_blank" rel="noreferrer">
                {source.document}
              </Link>
              {words.where(source.section, String(source.page))} <span className="font-mono">{source.requirementId}</span>
              <span className="mt-1 block italic">&ldquo;{source.quote}&rdquo;</span>
            </span>
          </li>
        ),
      )}
    </ul>
  )
}

/** A quiet note with an icon, for "what this means" lines. */
export function Note({ icon, children, tone = 'plain', testId }: { icon: ReactNode; children: ReactNode; tone?: 'plain' | 'hold' | 'cleared'; testId?: string }) {
  return (
    <p
      className={cx(
        'flex items-start gap-2 rounded-evidence p-4 text-label font-normal',
        tone === 'hold' ? 'bg-hold-50 text-hold-700' : tone === 'cleared' ? 'bg-cleared-50 text-cleared-700' : 'bg-mist text-ink-2',
      )}
      data-testid={testId}
    >
      <span aria-hidden className="mt-0.5 shrink-0">
        {icon}
      </span>
      <span className="min-w-0">{children}</span>
    </p>
  )
}

/** A plain table that scrolls sideways on a phone instead of squeezing. Numbers sit at the end of their cell. */
export function SimpleTable({
  caption,
  head,
  rows,
  numeric = [],
  testId,
}: {
  caption: string
  head: readonly string[]
  rows: readonly { id: string; cells: readonly ReactNode[] }[]
  numeric?: readonly number[]
  testId?: string
}) {
  return (
    /* Focusable, so a keyboard can scroll the table sideways on a phone. */
    <div
      className="overflow-x-auto rounded-index border border-line bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500"
      data-testid={testId}
      role="region"
      aria-label={caption}
      tabIndex={0}
    >
      <table className="w-full min-w-max border-collapse text-start">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            {head.map((label, index) => (
              <th key={label} scope="col" className={cx('px-4 py-3 text-caption font-normal text-ink-2', numeric.includes(index) ? 'text-end' : 'text-start')}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-line last:border-b-0">
              {row.cells.map((cell, index) => (
                <td key={index} className={cx('px-4 py-3 align-top text-body text-ink', numeric.includes(index) ? 'text-end tabular-nums' : 'text-start')}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
