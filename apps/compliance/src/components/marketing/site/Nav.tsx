'use client'

/**
 * The site navigation (docs/site/v2/DIRECTION.md, section 9).
 *
 * White, sticky, 80 px (64 on a phone). Under it, a 1 px ink rule grows from
 * the start edge over the first 400 px of scroll: the page's third and last
 * kind of motion. With reduced motion the rule is drawn in full.
 *
 * The bar opens with "Sectors": a small white panel under the bar that
 * lists the four kinds of business, each with one line on where it stands
 * (open, or a demo workspace not offered yet), and the page that says when
 * the others open. It is a disclosure, not a menu of commands: Escape, a
 * click outside it, focus leaving it or a new page closes it.
 *
 * Under 900 px the bar holds the logo and "Menu". Menu opens a full-height
 * white sheet with the links, Sign in and Book a walkthrough. Escape closes
 * it, focus stays inside it, and the page behind does not scroll.
 * Words arrive as props from the server layout.
 */
import NextLink from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

type Item = { href: string; label: string }
type Sector = { href: string; name: string; state: string }

const RULE_SPAN = 400

export function Nav({
  logo,
  sectors,
  links,
  menu,
  words,
}: {
  logo: ReactNode
  sectors: { label: string; items: readonly Sector[]; all: Item }
  links: readonly Item[]
  menu: readonly Item[]
  words: { home: string; label: string; signIn: string; walkthrough: string; open: string; close: string; menu: string; signInHref: string; walkthroughHref: string }
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const listButton = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)

  /* The nav rule. Written straight to a custom property: no React render per scroll event. */
  useEffect(() => {
    const node = header.current
    if (!node) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      node.style.setProperty('--ed-navrule', '1')
      return
    }
    let frame = 0
    const paint = () => {
      frame = 0
      node.style.setProperty('--ed-navrule', String(Math.min(1, Math.max(0, window.scrollY / RULE_SPAN))))
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(paint)
    }
    paint()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    button.current?.focus()
  }, [])

  useEffect(() => {
    setOpen(false)
    setListOpen(false)
  }, [pathname])

  /* The Sectors panel closes on Escape (focus back to its button), on a click outside, and when focus moves out of it. */
  useEffect(() => {
    if (!listOpen) return
    const inside = (node: EventTarget | null) => node instanceof Node && (list.current?.contains(node) || listButton.current?.contains(node))
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setListOpen(false)
      listButton.current?.focus()
    }
    const onPointer = (event: PointerEvent) => {
      if (!inside(event.target)) setListOpen(false)
    }
    const onFocus = (event: FocusEvent) => {
      if (!inside(event.target)) setListOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('focusin', onFocus)
    }
  }, [listOpen])

  useEffect(() => {
    if (!open) return
    const root = document.documentElement
    root.classList.add('ed-locked')
    const focusables = () => [button.current, ...Array.from(sheet.current?.querySelectorAll<HTMLElement>('a[href]') ?? [])].filter((node): node is HTMLElement => node !== null)
    focusables()[1]?.focus()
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
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      root.classList.remove('ed-locked')
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  const current = (href: string) => (pathname === href || pathname.startsWith(`${href}/`) ? 'page' : undefined)
  const onSector = sectors.items.some((item) => current(item.href))

  return (
    <header ref={header} className="ed-nav" data-open={open || undefined}>
      <div className="ed-wrap ed-nav-bar">
        <NextLink href="/" className="ed-logo" aria-label={words.home}>
          {logo}
        </NextLink>
        <nav aria-label={words.label} className="ed-nav-links">
          <div className="ed-sectors">
            <button
              ref={listButton}
              type="button"
              className="ed-sectors-button"
              aria-expanded={listOpen}
              aria-controls="ed-sectors"
              data-current={onSector || undefined}
              onClick={() => setListOpen((value) => !value)}
            >
              {sectors.label}
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                <path d="M1.5 3.5L5 7l3.5-3.5" />
              </svg>
            </button>
            <div id="ed-sectors" ref={list} className="ed-sectors-panel" hidden={!listOpen}>
              <ul>
                {sectors.items.map((item) => (
                  <li key={item.href}>
                    <NextLink href={item.href} aria-current={current(item.href)} onClick={() => setListOpen(false)}>
                      <span className="ed-sectors-name">{item.name}</span>
                      <span className="ed-sectors-state">{item.state}</span>
                    </NextLink>
                  </li>
                ))}
              </ul>
              <NextLink href={sectors.all.href} className="ed-sectors-all" onClick={() => setListOpen(false)}>
                {sectors.all.label}
              </NextLink>
            </div>
          </div>
          {links.map((link) => (
            <NextLink key={link.href} href={link.href} aria-current={current(link.href)}>
              {link.label}
            </NextLink>
          ))}
        </nav>
        <div className="ed-nav-end">
          <NextLink href={words.signInHref}>{words.signIn}</NextLink>
          <NextLink href={words.walkthroughHref} className="ed-btn ed-btn-line">
            {words.walkthrough}
          </NextLink>
        </div>
        <button ref={button} type="button" className="ed-menu-button" aria-expanded={open} aria-controls="ed-menu" onClick={() => (open ? close() : setOpen(true))}>
          {open ? words.close : words.open}
        </button>
      </div>
      <div className="ed-nav-rule" aria-hidden />
      <div id="ed-menu" ref={sheet} className="ed-menu" role="dialog" aria-modal="true" aria-label={words.menu} hidden={!open}>
        <nav aria-label={words.label}>
          {menu.map((link) => (
            <NextLink key={link.href} href={link.href} aria-current={current(link.href)} onClick={() => setOpen(false)}>
              {link.label}
            </NextLink>
          ))}
        </nav>
        <div className="ed-menu-end">
          <NextLink href={words.signInHref} className="ed-btn ed-btn-line" onClick={() => setOpen(false)}>
            {words.signIn}
          </NextLink>
          <NextLink href={words.walkthroughHref} className="ed-btn ed-btn-fill" onClick={() => setOpen(false)}>
            {words.walkthrough}
          </NextLink>
        </div>
      </div>
    </header>
  )
}
