import { ICON_SIZE, cx, Link, StatusPill, type Status } from '@identlayer/ui'
import { CircleCheck, CircleMinus, ShieldAlert, ShieldCheck } from 'lucide-react'
import NextLink from 'next/link'
import type { ReactNode } from 'react'

/**
 * Small pieces the buyer file screens share: the developer portal, the public
 * check and the console panel. They hold no words of their own: every label
 * comes in as a prop from a server component that read the message files.
 */

export const FILE_STATUS: Record<'with_compliance' | 'cleared' | 'declined', Status> = { with_compliance: 'progress', cleared: 'cleared', declined: 'declined' }

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link asChild quiet className="text-label">
      <NextLink href={href}>{children}</NextLink>
    </Link>
  )
}

/** A section with a heading and an optional line under it. */
export function FileSection({ id, title, description, children, className }: { id: string; title: string; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={`${id}-title`} className={cx('flex flex-col gap-4', className)}>
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-card text-ink">
          {title}
        </h2>
        {description !== undefined ? <p className="max-w-reading text-body text-ink-2">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}

/** Label and value pairs in a grid that reflows from one column on a phone. */
export function FileFacts({ items, columns = 2 }: { items: readonly (readonly [string, ReactNode])[]; columns?: 2 | 3 }) {
  return (
    <dl className={cx('grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2', columns === 3 && 'lg:grid-cols-3')}>
      {items.map(([label, value], index) => (
        <div key={`${index}-${label}`} className="flex min-w-0 flex-col gap-1">
          <dt className="text-label font-normal text-ink-2">{label}</dt>
          <dd className="min-w-0 text-body break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The four checks, each with an icon and its state in words. */
export function CheckList({ items }: { items: readonly { id: string; label: string; state: string; done: boolean }[] }) {
  return (
    <ul className="flex flex-col" data-testid="file-checks">
      {items.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-4 border-t border-line py-4 last:border-b">
          <span className="flex min-w-0 items-center gap-3 text-body text-ink">
            {item.done ? (
              <CircleCheck aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-cleared-700" />
            ) : (
              <CircleMinus aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-3" />
            )}
            {item.label}
          </span>
          <span className={cx('shrink-0 text-label', item.done ? 'text-cleared-700' : 'text-ink-2')}>{item.state}</span>
        </li>
      ))}
    </ul>
  )
}

/** A hash in full, in mono, wrapping where it must and selectable in one go. */
export function Hash({ value, small = false, testId }: { value: string; small?: boolean; testId?: string }) {
  return (
    <code className={cx('block font-mono font-normal break-all select-all', small ? 'text-caption text-ink-2' : 'text-label text-ink')} data-testid={testId}>
      {value}
    </code>
  )
}

/** "Matches its record", as icon plus words. */
export function IntactTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-cleared-50 ps-2 pe-3 text-caption whitespace-nowrap text-cleared-700">
      <ShieldCheck aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
      {children}
    </span>
  )
}

/** "Refused" or "No longer matches its record", as icon plus words. */
export function RefusedTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-declined-50 ps-2 pe-3 text-caption whitespace-nowrap text-declined-700">
      <ShieldAlert aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
      {children}
    </span>
  )
}

export function FileStatus({ status, label, size = 'md' }: { status: keyof typeof FILE_STATUS; label: string; size?: 'sm' | 'md' }) {
  return <StatusPill status={FILE_STATUS[status]} label={label} size={size} />
}

/** A calm notice: an icon, a title and one or two sentences. For refusals and empty answers. */
export function Notice({ tone, icon, title, children, testId }: { tone: 'cleared' | 'hold' | 'declined' | 'plain'; icon: ReactNode; title: string; children?: ReactNode; testId?: string }) {
  const tones = { cleared: 'bg-cleared-50 text-cleared-700', hold: 'bg-hold-50 text-hold-700', declined: 'bg-declined-50 text-declined-700', plain: 'bg-mist text-ink' } as const
  return (
    <div role="status" className={cx('flex items-start gap-3 rounded-index p-6', tones[tone])} data-testid={testId}>
      <span className="mt-1 shrink-0">{icon}</span>
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-card">{title}</p>
        {children !== undefined ? <div className="max-w-reading text-body">{children}</div> : null}
      </div>
    </div>
  )
}
