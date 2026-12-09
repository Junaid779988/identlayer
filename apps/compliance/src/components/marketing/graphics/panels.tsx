/**
 * The five pictures of a check: documents, ownership tree, payments,
 * screening lists, and the risk rating with its reasons. Each one is the
 * inside of the buyer file's window, and each can stand alone on a page.
 *
 * `XBody` is the bare picture and reads its variables from whatever encloses
 * it. `XPanel` is the standalone graphic: the picture on a mist panel with its
 * caption, a `progress` prop, and an accessible name.
 */
import { cx } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { DEMO } from './demo'
import { Aed, bind, Graphic, LandedCheck, Mono, vars, type GraphicProps } from './parts'
import type { GraphicName } from './timelines'

type T = Awaited<ReturnType<typeof getTranslations<'marketing'>>>

/* ---------- 1. Documents ---------- */

export function DocumentsBody({ t }: { t: T }) {
  const documents = [
    { label: t('graphics.documents.licence'), id: DEMO.licence },
    { label: t('graphics.documents.passport'), id: DEMO.passport },
  ]
  return (
    <div className="grid grid-cols-2 gap-3">
      {documents.map((document, index) => (
        <div key={document.id} className="mk-rise relative overflow-hidden rounded-evidence border border-line bg-canvas p-3 sm:p-4" style={bind(`d${index}`, { '--rise': '8px' })}>
          <div className="grid w-16 gap-1.5">
            <i className="mb-0.5 block h-3.5 w-10 rounded-full bg-cobalt-100" />
            <i className="block h-1 rounded-full bg-line" />
            <i className="block h-1 w-3/4 rounded-full bg-line" />
            <i className="block h-1 rounded-full bg-line" />
          </div>
          <b className="mt-5 block text-label">{document.label}</b>
          <Mono className="block text-caption font-normal text-ink-2">{document.id}</Mono>
          <i className="mk-scan" style={vars({ '--s': `var(--s${index}, 1)`, '--so': `var(--so${index}, 0)` })} />
          <span className="mk-pop absolute end-3 top-3" style={bind(`ok${index}`)}>
            <LandedCheck />
          </span>
        </div>
      ))}
    </div>
  )
}

/* ---------- 2. Ownership tree ---------- */

function Node({ index, person, name, share }: { index: number; person?: boolean; name: string; share?: string }) {
  return (
    <span className={cx('mk-node', `mk-node-${index}`, person ? 'border-cobalt-100 bg-cobalt-50 text-cobalt-700' : 'border-line bg-canvas text-ink')} style={bind(`n${index}`)}>
      {name}
      {share ? <Mono className={cx('font-normal', person ? 'text-cobalt-700' : 'text-ink-2')}>{share}</Mono> : null}
    </span>
  )
}

export function TreeBody() {
  return (
    <div className="mk-tree">
      <i className="mk-tree-line mk-tree-v0 mk-grow-y" style={bind('l0')} />
      <i className="mk-tree-line mk-tree-v1 mk-grow-y" style={bind('l1a')} />
      <i className="mk-tree-line mk-tree-hz mk-grow-x" style={bind('l1b')} />
      <i className="mk-tree-line mk-tree-v2 mk-grow-y" style={bind('l1c')} />
      <i className="mk-tree-line mk-tree-v3 mk-grow-y" style={bind('l1c')} />
      <Node index={0} name={DEMO.buyer} />
      <Node index={1} name={DEMO.holding} share={DEMO.holdingShare} />
      <Node index={2} person name={DEMO.owners[0].name} share={DEMO.owners[0].share} />
      <Node index={3} person name={DEMO.owners[1].name} share={DEMO.owners[1].share} />
    </div>
  )
}

/* ---------- 3. Source of funds ---------- */

export function FundsBody({ t }: { t: T }) {
  const rows = [
    { label: t('graphics.funds.bank'), amount: DEMO.bank },
    { label: t('graphics.funds.cash'), amount: DEMO.cash },
  ]
  return (
    <div>
      <div className="grid gap-2">
        {rows.map((row, index) => (
          <div key={row.label} className="mk-rise flex h-10 items-center justify-between rounded-evidence border border-line bg-canvas px-3 text-label sm:px-3.5" style={bind(`f${index}`, { '--rise': '8px' })}>
            <span>{row.label}</span>
            <Aed amount={row.amount} />
          </div>
        ))}
      </div>
      <div className="mk-rise mt-3 flex items-center justify-between px-3 text-label sm:px-3.5" style={bind('f2', { '--rise': '8px' })}>
        <span>{t('graphics.funds.price')}</span>
        <span className="inline-flex items-center gap-2">
          <Aed amount={DEMO.price} />
          <span className="mk-pop inline-flex" style={bind('fk')}>
            <LandedCheck size={18} />
          </span>
        </span>
      </div>
    </div>
  )
}

/* ---------- 4. Screening ---------- */

export function ScreeningBody({ t }: { t: T }) {
  const lists = [t('graphics.screening.un'), t('graphics.screening.uae'), t('graphics.screening.pep')]
  return (
    <div className="grid gap-2">
      {lists.map((list, index) => (
        <div key={list} className="relative flex h-11 items-center justify-between overflow-hidden rounded-evidence border border-line bg-canvas px-3 text-caption sm:px-3.5 sm:text-label">
          <i className="mk-sweep" style={vars({ '--q': `var(--q${index}, 1)`, '--qo': `var(--qo${index}, 0)` })} />
          <span className="relative">{list}</span>
          <span className="mk-slide relative inline-flex items-center gap-1.5 text-caption text-cleared-700" style={bind(`m${index}`, { '--shift': '6px' })}>
            <LandedCheck size={16} />
            {t('graphics.screening.noMatch')}
          </span>
        </div>
      ))}
    </div>
  )
}

/* ---------- 5. Risk, with its reasons ---------- */

export function RiskBody({ t }: { t: T }) {
  const reasons = [t('graphics.risk.owners'), t('graphics.risk.lists'), t('graphics.risk.bank')]
  return (
    <div>
      <div className="grid grid-cols-3 gap-1.5">
        <i className="relative block h-1.5 overflow-hidden rounded-full bg-line">
          <i className="mk-grow-x absolute inset-0 rounded-full bg-cleared-500" style={bind('fill')} />
        </i>
        <i className="block h-1.5 rounded-full bg-line" />
        <i className="block h-1.5 rounded-full bg-line" />
        <span className="mk-low mt-0.5 text-caption">{t('graphics.risk.low')}</span>
        <span className="mt-0.5 text-caption text-ink-3">{t('graphics.risk.medium')}</span>
        <span className="mt-0.5 text-caption text-ink-3">{t('graphics.risk.high')}</span>
      </div>
      <div className="mt-2.5">
        <p className="text-caption text-ink-2">{t('graphics.risk.why')}</p>
        {reasons.map((reason, index) => (
          <span key={reason} className="mk-rise block w-fit text-label font-normal text-cobalt-700 underline decoration-1 underline-offset-4" style={bind(`y${index}`, { '--rise': '6px' })}>
            {reason}
          </span>
        ))}
      </div>
    </div>
  )
}

/* ---------- Standalone panels ---------- */

function Panel({ name, label, caption, note, className, children, ...graphic }: GraphicProps & { name: GraphicName; label: string; caption: string; note?: string; children: ReactNode }) {
  return (
    <Graphic name={name} label={label} className={cx('rounded-summary bg-mist p-6 sm:p-8', className)} {...graphic}>
      <p className="text-label text-ink-2">{caption}</p>
      <div className="relative mt-4">{children}</div>
      {note ? <p className="mt-4 text-caption font-normal text-ink-2">{note}</p> : null}
    </Graphic>
  )
}

export async function DocumentsPanel(props: GraphicProps) {
  const t = await getTranslations('marketing')
  return (
    <Panel name="documents" label={t('graphics.documents.alt')} caption={t('graphics.documents.caption')} {...props}>
      <DocumentsBody t={t} />
    </Panel>
  )
}

/** The ownership tree. `note` adds the one line of caption used on the real estate page and the beneficial owner guide. */
export async function OwnershipTree({ note = false, ...props }: GraphicProps & { note?: boolean }) {
  const t = await getTranslations('marketing')
  return (
    <Panel
      name="tree"
      label={t('graphics.tree.alt', { company: DEMO.buyer, holding: DEMO.holding })}
      caption={t('graphics.tree.caption')}
      note={note ? t('graphics.tree.note') : undefined}
      {...props}
    >
      <TreeBody />
    </Panel>
  )
}

export async function FundsPanel(props: GraphicProps) {
  const t = await getTranslations('marketing')
  return (
    <Panel name="funds" label={t('graphics.funds.alt')} caption={t('graphics.funds.caption')} {...props}>
      <FundsBody t={t} />
    </Panel>
  )
}

export async function ScreeningPanel(props: GraphicProps) {
  const t = await getTranslations('marketing')
  return (
    <Panel name="screening" label={t('graphics.screening.alt')} caption={t('graphics.screening.caption')} {...props}>
      <ScreeningBody t={t} />
    </Panel>
  )
}

/** The risk rating with the reasons behind it. Officer's view: caption it so wherever it is used. */
export async function RiskReasons(props: GraphicProps) {
  const t = await getTranslations('marketing')
  return (
    <Panel name="risk" label={t('graphics.risk.alt')} caption={t('graphics.risk.caption')} {...props}>
      <RiskBody t={t} />
    </Panel>
  )
}
