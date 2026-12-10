'use client'

/**
 * Plays the hero film: writes `frame(t)` (./film.ts) onto the folder the
 * server rendered. Plays once when the fonts are ready, then stops on the last
 * frame. A pause and play control is always visible; each chapter is a button
 * that jumps to its sheet; the caption line is polite live text.
 *
 * `?t=4.6` freezes the film at that second, for checking and for the export
 * script (scripts/site/export-hero.cjs), which also seeks frame by frame with
 * the `edfilm:seek` event. With reduced motion the film shows its last frame.
 */
import { ICON_SIZE } from '@identlayer/ui'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { frozenParam, prefersReducedMotion } from '../motion/useScrollMoment'
import { chapterTime, FILM, frame } from './film'

const SLIDE_RISE = 18
const SLIDE_TURN = 3

export function FilmPlayer({
  children,
  times,
  states,
  captions,
  chapters,
  who,
  words,
}: {
  children: ReactNode
  times: string[]
  states: string[]
  captions: string[]
  chapters: string[]
  who: string
  words: { pause: string; play: string; again: string; chapters: string }
}) {
  const root = useRef<HTMLDivElement>(null)
  const time = useRef(0)
  const [running, setRunning] = useState(false)
  const [landed, setLanded] = useState(0)
  const [ended, setEnded] = useState(false)
  const [progress, setProgress] = useState<number[]>(() => frame(0).chapters)

  const draw = useCallback(
    (t: number) => {
      const node = root.current
      if (!node) return
      time.current = t
      const f = frame(t)
      const stack = node.querySelector<HTMLElement>('[data-film="stack"]')
      const travel = (stack?.clientWidth ?? 600) + 120
      node.querySelectorAll<HTMLElement>('[data-film-sheet]').forEach((sheet, index) => {
        const k = f.sheets[index] ?? 0
        const rest = 1 - k
        sheet.style.visibility = (t - FILM.first - index * FILM.step) <= 0 ? 'hidden' : 'visible'
        sheet.style.transform = rest === 0 ? 'none' : `translate3d(${rest * travel}px, ${-rest * SLIDE_RISE}px, 0) rotate(${rest * SLIDE_TURN}deg)`
      })
      const set = (name: string, apply: (el: HTMLElement) => void) => {
        const el = node.querySelector<HTMLElement>(`[data-film="${name}"]`)
        if (el) apply(el)
      }
      set('empty', (el) => (el.style.visibility = t > FILM.first ? 'hidden' : 'visible'))
      set('clock', (el) => (el.textContent = times[f.landed] ?? ''))
      set('status', (el) => (el.textContent = states[f.landed] ?? ''))
      set('fp', (el) => (el.style.visibility = f.fingerprint ? 'visible' : 'hidden'))
      node.style.setProperty('--cash', String(f.cash))
      node.style.setProperty('--sign', String(f.sign))
      setLanded(f.landed)
      setProgress(f.chapters)
      setEnded(t >= FILM.duration)
    },
    [times, states],
  )

  /* The clock. One requestAnimationFrame loop while running. */
  useEffect(() => {
    if (!running) return
    let last: number | null = null
    let id = 0
    const tick = (now: number) => {
      if (last !== null) time.current += (now - last) / 1000
      last = now
      if (time.current >= FILM.duration) {
        draw(FILM.duration)
        setRunning(false)
        return
      }
      draw(time.current)
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [running, draw])

  /* First frame: frozen by ?t=, the last frame under reduced motion, otherwise play once the fonts are in. */
  useEffect(() => {
    const frozen = frozenParam('t')
    const onSeek = (event: Event) => {
      setRunning(false)
      draw(Number((event as CustomEvent<number>).detail))
    }
    window.addEventListener('edfilm:seek', onSeek)
    const onResize = () => draw(time.current)
    window.addEventListener('resize', onResize)
    let cancelled = false
    if (frozen !== null) draw(Math.min(FILM.duration, Math.max(0, frozen)))
    else if (prefersReducedMotion()) draw(FILM.duration)
    else {
      draw(0)
      void document.fonts.ready.then(() => {
        if (!cancelled) setRunning(true)
      })
    }
    document.documentElement.dataset['edfilm'] = 'ready'
    return () => {
      cancelled = true
      window.removeEventListener('edfilm:seek', onSeek)
      window.removeEventListener('resize', onResize)
    }
  }, [draw])

  const toggle = () => {
    if (running) return setRunning(false)
    if (time.current >= FILM.duration) draw(0)
    setRunning(true)
  }

  const label = running ? words.pause : ended ? words.again : words.play

  return (
    <div ref={root} className="ed-wrap ed-film-wrap">
      {children}
      <div className="ed-film-foot">
        <button type="button" className="ed-pp" aria-label={label} title={label} onClick={toggle}>
          <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 14 14" aria-hidden>
            {running ? <path d="M3 2h3v10H3zM8 2h3v10H8z" fill="currentColor" /> : <path d="M3 1.5l9 5.5-9 5.5z" fill="currentColor" />}
          </svg>
        </button>
        <ol className="ed-chapters" aria-label={words.chapters}>
          {chapters.map((name, index) => (
            <li key={name}>
              <button
                type="button"
                aria-current={landed === index + 1 ? 'step' : undefined}
                style={{ '--p': progress[index] ?? 0 } as CSSProperties}
                onClick={() => draw(chapterTime(index))}
              >
                <span>{name}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="ed-capline">
          <p aria-live="polite">
            <span className="ed-mono">{times[landed]}</span>
            {captions[landed]}
          </p>
          <p className="ed-capline-who">{who}</p>
        </div>
      </div>
    </div>
  )
}
