'use client'

/**
 * The site navigation (docs/site/v2/DIRECTION.md, section 9).
 *
 * White, sticky, 80 px (64 on a phone). Under it, a 1 px ink rule grows from
 * the start edge over the first 400 px of scroll: the page's third and last
 * kind of motion. With reduced motion the rule is drawn in full.
 *
 * Under 760 px the bar holds the logo and "Menu". Menu opens a full-height
 * white sheet with six links, Sign in and Book a walkthrough. Escape closes
 * it, focus stays inside it, and the page behind does not scroll.
 * Words arrive as props from the server layout.
 */
import NextLink from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

type Item = { href: string; label: string }

const RULE_SPAN = 400

export function Nav({
  logo,
  links,
  menu,
  words,
}: {
  logo: ReactNode
  links: readonly Item[]
  menu: readonly Item[]
  words: { home: string; label: string; signIn: string; walkthrough: string; open: string; close: string; menu: string; signInHref: string; walkthroughHref: string }
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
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

  useEffect(() => setOpen(false), [pathname])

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

  return (
    <header ref={header} className="ed-nav" data-open={open || undefined}>
      <div className="ed-wrap ed-nav-bar">
        <NextLink href="/" className="ed-logo" aria-label={words.home}>
          {logo}
        </NextLink>
        <nav aria-label={words.label} className="ed-nav-links">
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
