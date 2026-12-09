'use client'

/**
 * The marketing navigation (docs/site/DIRECTION.md, section 6).
 *
 * Sticky and solid. 72 px at the top of the page; after 8 px of scroll it
 * settles to 56 px and gains a hairline. It never hides. Under 1024 px: the
 * logo, "Get started" and a menu button that opens a full-height sheet with
 * focus trapped inside, Escape to close, and the page behind held still.
 * Words arrive as props from the server layout.
 */
import { cx } from '@identlayer/ui'
import NextLink from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

type Item = { href: string; label: string }

export function SiteNav({
  logo,
  links,
  labels,
}: {
  logo: ReactNode
  links: readonly Item[]
  labels: { nav: string; home: string; signIn: string; start: string; walkthrough: string; open: string; close: string; menu: string }
}) {
  const pathname = usePathname()
  const [stuck, setStuck] = useState(false)
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    button.current?.focus()
  }, [])

  /* Close on navigation. */
  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    const root = document.documentElement
    root.classList.add('mk-locked')
    const focusables = () => Array.from(sheet.current?.querySelectorAll<HTMLElement>('a[href], button') ?? []).concat(button.current ? [button.current] : [])
    focusables()[0]?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
        return
      }
      if (event.key !== 'Tab') return
      const list = focusables()
      const first = list[0]
      const last = list[list.length - 1]
      if (!first || !last) return
      const active = document.activeElement
      const index = list.indexOf(active as HTMLElement)
      if (event.shiftKey && (active === first || index === -1)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || index === -1)) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      root.classList.remove('mk-locked')
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  const current = (href: string) => pathname === href || pathname.startsWith(`${href}/`)

  return (
    <header className={cx('mk-nav', stuck && 'is-stuck', open && 'is-open')}>
      <div className="mk-wrap mk-nav-in">
        <NextLink href="/" className="mk-logo" aria-label={labels.home}>
          {logo}
        </NextLink>
        <nav aria-label={labels.nav} className="mk-nav-links">
          {links.map((link) => (
            <NextLink key={link.href} href={link.href} aria-current={current(link.href) ? 'page' : undefined}>
              {link.label}
            </NextLink>
          ))}
        </nav>
        <div className="mk-nav-end">
          <NextLink href="/sign-in" className="mk-nav-signin">
            {labels.signIn}
          </NextLink>
          <NextLink href="/sign-up" className="mk-btn mk-btn-primary mk-btn-sm">
            {labels.start}
          </NextLink>
          <button
            ref={button}
            type="button"
            className="mk-menu-button"
            aria-expanded={open}
            aria-controls="mk-menu"
            aria-label={open ? labels.close : labels.open}
            onClick={() => (open ? close() : setOpen(true))}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden>
              <path className="mk-menu-a" d="M4 9h16" />
              <path className="mk-menu-b" d="M4 15h16" />
            </svg>
          </button>
        </div>
      </div>
      <div id="mk-menu" ref={sheet} className="mk-sheet" role="dialog" aria-modal="true" aria-label={labels.menu} hidden={!open}>
        <nav aria-label={labels.nav} className="mk-sheet-links">
          {links.map((link, index) => (
            <NextLink key={link.href} href={link.href} aria-current={current(link.href) ? 'page' : undefined} style={{ '--i': index } as CSSProperties} onClick={() => setOpen(false)}>
              {link.label}
            </NextLink>
          ))}
        </nav>
        <div className="mk-sheet-end">
          <NextLink href="/sign-in" className="mk-btn mk-btn-quiet" onClick={() => setOpen(false)}>
            {labels.signIn}
          </NextLink>
          <NextLink href="/contact" className="mk-btn mk-btn-quiet" onClick={() => setOpen(false)}>
            {labels.walkthrough}
          </NextLink>
        </div>
      </div>
    </header>
  )
}
