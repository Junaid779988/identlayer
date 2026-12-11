'use client'

import { RowCard, type RowCardProps } from '@identlayer/ui'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'

/**
 * Brief 6.6, "Interaction: hover deepens the border to ink-3; no lift, no
 * shadow. Selected adds a 2px cobalt-500 outline." (surfaces pass, 11 December
 * 2026). On the console queue (and the console home's queue), the match list
 * and the desk queue, the card whose record the officer opened last from this
 * list is the selected card: when they come back, by the review's back link
 * or by the browser's back button, it carries the outline, so they see where
 * they were.
 *
 * None of these lists is a split view, and none moves between cards with the
 * arrow keys (each card is a plain list item, its controls reached with Tab),
 * so "selected" here is the record opened last. Brief 6 asks for keyboard use
 * in general ("The console is keyboard-friendly and has a dense mode", 6.2
 * principle 7; "Full keyboard paths through the console", 6.11), not for
 * arrow keys on lists, so none is added (doors pass; question 273). Tab and
 * Enter on the opening control mark the card as a click does.
 *
 * Only the control that opens the record marks the card: the one inside
 * `OpensRecord`. Another control on the card (a disclosure, a call's
 * details) opens nothing, so it marks nothing (doors pass, 11 December
 * 2026; before, any link or button inside the card did). The back
 * links keep their addresses: what was opened is kept in this tab's
 * sessionStorage under the list's own path, as an opaque key the list itself
 * gave (a queue item id, a party id with a list reference, a client id with
 * an item id), never a name, kept only as a digest (below), and it ends when
 * the tab closes. The outline is
 * drawn by `RowCard` itself (`selected`, `data-selected`).
 */

const STORE = 'identlayer.opened'
const EVENT = 'identlayer:opened'

/** The part of Web Storage this needs, so the keeping can be tested without a browser. */
export type OpenedStore = Pick<Storage, 'getItem' | 'setItem'>

/*
 * What is kept is a digest of the key, never the key: a console queue key names what the card is (`report:<id>`)
 * and a desk queue key names the client organisation, and sessionStorage outlives a sign-out in the same tab, so the
 * next person on a shared screen could read it (rule 3, no tipping off; surfaces review, 11 December 2026). The
 * digest is cyrb53 (a public-domain 53-bit string hash, two 32-bit multiply-xor lanes): it only has to tell the cards
 * of one list apart, it is not a secret.
 */
function digest(key: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < key.length; i += 1) {
    const ch = key.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

function entries(storage: OpenedStore): Record<string, unknown> {
  const value: unknown = JSON.parse(storage.getItem(STORE) ?? '{}')
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

/** True when `key` is the record last opened from `list`. Storage refused or unreadable: false. */
export function isOpened(storage: OpenedStore, list: string, key: string): boolean {
  try {
    return entries(storage)[list] === digest(key)
  } catch {
    return false
  }
}

/** Keeps `key` as the record last opened from `list`. Storage refused (a private window with no quota): nothing is kept. */
export function rememberOpened(storage: OpenedStore, list: string, key: string): void {
  try {
    let current: Record<string, unknown> = {}
    try {
      current = entries(storage)
    } catch {
      /* Unreadable: start again. */
    }
    storage.setItem(STORE, JSON.stringify({ ...current, [list]: digest(key) }))
  } catch {
    /* Nothing is marked, the list works as before. */
  }
}

function read(list: string, key: string): boolean {
  return isOpened(window.sessionStorage, list, key)
}

function write(list: string, key: string): void {
  rememberOpened(window.sessionStorage, list, key)
  window.dispatchEvent(new CustomEvent(EVENT, { detail: list }))
}

/** The attribute that names the control opening a card's record. */
export const OPENS_RECORD = 'data-opens-record'

/** The part of a DOM element this needs, so the check can be tested without a browser. */
export type ClosestElement = { closest(selector: string): ClosestElement | null }

/**
 * Whether a click on `target` follows the card's own opening control: a link
 * or button that sits inside `OpensRecord`. A click on the card's face, or on
 * any other control on it, does not.
 */
export function clickOpensRecord(target: ClosestElement | null): boolean {
  const control = target?.closest('a[href], button') ?? null
  return control !== null && control.closest(`[${OPENS_RECORD}]`) !== null
}

/** Wraps the one control that opens the card's record. Draws nothing of its own (`display: contents`). */
export function OpensRecord({ children }: { children: ReactNode }) {
  return (
    <div {...{ [OPENS_RECORD]: '' }} className="contents">
      {children}
    </div>
  )
}

export type OpenedRowCardProps = Omit<RowCardProps, 'selected'> & {
  /** What this card opens, unique in its list. Kept as given, so pass an id, never a name. */
  openKey: string
}

/** A row card that is selected while its record is the one last opened from this list. */
export function OpenedRowCard({ openKey, onClickCapture, ...props }: OpenedRowCardProps) {
  const list = usePathname()
  const [selected, setSelected] = useState(false)
  useEffect(() => {
    const sync = () => setSelected(read(list, openKey))
    sync()
    window.addEventListener(EVENT, sync)
    return () => window.removeEventListener(EVENT, sync)
  }, [list, openKey])
  return (
    <RowCard
      {...props}
      selected={selected}
      data-open-key={openKey}
      onClickCapture={(event: MouseEvent<HTMLDivElement>) => {
        /* Only the card's own opening control (inside OpensRecord) opens its record; any other control marks nothing. */
        if (event.target instanceof Element && clickOpensRecord(event.target)) write(list, openKey)
        onClickCapture?.(event)
      }}
    />
  )
}
