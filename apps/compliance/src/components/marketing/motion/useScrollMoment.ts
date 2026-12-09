'use client'

/**
 * A page's one scroll moment (DIRECTION.md, section 7): progress `p` from 0
 * to 1 as the page scrolls through a runway (at most 210vh, with a sticky
 * stage inside), handed to `paint` once per animation frame.
 *
 *   const runway = useRef<HTMLDivElement>(null)
 *   useScrollMoment(runway, (p) => { ...write styles from a pure function of p... })
 *
 * `?p=0.4` in the address freezes the moment at that point. With reduced
 * motion it is painted once at p = 1, the end state. `paint` should write to
 * the DOM directly (custom properties, textContent) and keep React state for
 * changes that happen a handful of times, not every frame.
 */
import { useEffect, useRef, type RefObject } from 'react'
import { clamp01 } from './ease'

/** A number from the address (`?t=`, `?p=`), or null. Used to freeze motion for checking. */
export function frozenParam(name: string): number | null {
  const raw = new URLSearchParams(window.location.search).get(name)
  return raw !== null && raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function useScrollMoment(runway: RefObject<HTMLElement | null>, paint: (p: number) => void) {
  const latest = useRef(paint)
  latest.current = paint
  useEffect(() => {
    const node = runway.current
    if (!node) return
    const frozen = frozenParam('p')
    const still = frozen !== null ? clamp01(frozen) : prefersReducedMotion() ? 1 : null
    let frame = 0
    const run = () => {
      frame = 0
      if (still !== null) return latest.current(still)
      const span = node.offsetHeight - window.innerHeight
      latest.current(span > 0 ? clamp01(-node.getBoundingClientRect().top / span) : 1)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(run)
    }
    run()
    if (still !== null) return
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
    }
  }, [runway])
}
