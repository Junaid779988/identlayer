'use client'

/**
 * Plays the hero film. The film is `filmAt(t)`; this only decides `t`.
 *
 * - Runs while at least 15% of the film is on screen and the tab is visible.
 * - A visible pause control (WCAG 2.2.2). With reduced motion it does not run
 *   at all and the server-rendered final frame stays.
 * - QA and export: `?t=12.4` freezes a frame, `?film=1` shows only the stage
 *   at 1920 x 1080, and `window.seekFilm(t)` draws any moment.
 * - Fits the 1060 x 512 drawing to the stage (scale .8 to 1.1). Under 1024 px
 *   the film is a camera on one column and is not scaled.
 */
import { cx } from '@identlayer/ui'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { fmt, OUT } from '../motion/ease'
import { chapterAt, filmAt, FILM_DURATION, POSTER_T, type FilmFrame } from './timeline'

declare global {
  interface Window {
    seekFilm?: (t: number) => number
    FILM?: { duration: number; poster: number }
  }
}

type Labels = { chapters: readonly string[]; legend: string; pause: string; play: string; caption: string }

const NARROW = '(max-width: 1023px)'
const WIDTH = 1060

export function FilmPlayer({ rootVars, labels, children }: { rootVars: Record<string, string>; labels: Labels; children: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [paused, setPaused] = useState(false)
  const [chapter, setChapter] = useState(chapterAt(POSTER_T))
  const control = useRef<{ toggle: (pause: boolean) => void } | null>(null)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const query = new URLSearchParams(window.location.search)
    const filmMode = query.has('film')
    const frozen = query.get('t')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches && !query.has('motion')
    if (filmMode) document.documentElement.classList.add('mk-filmmode')
    let disposed = false

    /* Every slot, and a cache of what was last written, so a frame only touches what changed. */
    const slots: { [K in keyof FilmFrame]?: HTMLElement } = { root: stage }
    stage.querySelectorAll<HTMLElement>('[data-slot]').forEach((node) => {
      slots[node.dataset['slot'] as keyof FilmFrame] = node
    })
    const written = new Map<string, string>()
    let lastChapter = -2
    const draw = (t: number) => {
      const frame = filmAt(t)
      for (const slot in frame) {
        const node = slots[slot as keyof FilmFrame]
        const vars = frame[slot as keyof FilmFrame]
        if (!node) continue
        for (const key in vars) {
          const value = fmt(vars[key] ?? 0)
          const cacheKey = slot + key
          if (written.get(cacheKey) !== value) {
            written.set(cacheKey, value)
            node.style.setProperty(key, value)
          }
        }
      }
      const now = chapterAt(t)
      if (now !== lastChapter) {
        lastChapter = now
        setChapter(now)
      }
    }

    /* Fit the drawing to the stage. */
    const narrow = window.matchMedia(NARROW)
    const frameEl = stage.querySelector<HTMLElement>('.mk-film-frame')
    const fit = () => {
      if (filmMode) return stage.style.setProperty('--fs', '1.66')
      if (narrow.matches || !frameEl) return stage.style.removeProperty('--fs')
      const scale = Math.max(0.8, Math.min(1.1, frameEl.clientWidth / WIDTH))
      stage.style.setProperty('--fs', fmt(scale))
    }
    fit()
    const resize = new ResizeObserver(fit)
    if (frameEl) resize.observe(frameEl)

    /* The stage grows a little over the first 320 px of scroll. Desktop only. */
    const onScroll = () => {
      if (reduce || narrow.matches || filmMode) return stage.style.removeProperty('--ss')
      stage.style.setProperty('--ss', fmt(1 + 0.03 * OUT(Math.min(1, window.scrollY / 320))))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()

    let playing = false
    let userPaused = false
    let inView = true
    let raf = 0
    let start = 0
    let now = 0
    const tick = (ms: number) => {
      now = ((ms - start) / 1000) % FILM_DURATION
      draw(now)
      raf = requestAnimationFrame(tick)
    }
    const play = () => {
      if (playing) return
      playing = true
      start = performance.now() - now * 1000
      raf = requestAnimationFrame(tick)
    }
    const stop = () => {
      playing = false
      cancelAnimationFrame(raf)
    }
    const decide = () => (!disposed && inView && !userPaused && !document.hidden ? play() : stop())
    control.current = {
      toggle: (pause) => {
        userPaused = pause
        decide()
      },
    }

    window.seekFilm = (t) => {
      stop()
      userPaused = true
      now = ((t % FILM_DURATION) + FILM_DURATION) % FILM_DURATION
      draw(now)
      return now
    }
    window.FILM = { duration: FILM_DURATION, poster: POSTER_T }

    let observer: IntersectionObserver | null = null
    const onVisibility = () => decide()
    if (frozen !== null) {
      window.seekFilm(Number.parseFloat(frozen) || 0)
    } else if (filmMode) {
      window.seekFilm(0)
    } else if (!reduce) {
      now = 0
      draw(0)
      observer = new IntersectionObserver(
        (entries) => {
          inView = entries[0]?.isIntersecting ?? false
          decide()
        },
        { threshold: 0.15 },
      )
      void document.fonts.ready.then(() => {
        if (!disposed) observer?.observe(stage)
      })
      document.addEventListener('visibilitychange', onVisibility)
    }

    return () => {
      disposed = true
      stop()
      observer?.disconnect()
      resize.disconnect()
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', onVisibility)
      document.documentElement.classList.remove('mk-filmmode')
      delete window.seekFilm
    }
  }, [])

  const toggle = () => {
    const next = !paused
    setPaused(next)
    control.current?.toggle(next)
  }

  return (
    <div ref={stageRef} className="mk-stage" style={rootVars as CSSProperties} data-film-stage>
      <div className="mk-film-frame">{children}</div>
      <div className="mk-stage-foot">
        <p className="mk-stage-cap">{labels.caption}</p>
        <div className="mk-film-bar">
          <ol aria-label={labels.legend}>
            {labels.chapters.map((name, index) => (
              <li key={name} className={cx(chapter >= index && 'is-on')} aria-current={chapter === index ? 'step' : undefined} style={{ '--p': `var(--ch${index})` } as CSSProperties}>
                {name}
              </li>
            ))}
          </ol>
          <button type="button" className="mk-film-toggle" aria-pressed={paused} aria-label={paused ? labels.play : labels.pause} onClick={toggle}>
              {paused ? (
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.6-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6z" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <rect x="6.5" y="5" width="3.5" height="14" rx="1" />
                  <rect x="14" y="5" width="3.5" height="14" rx="1" />
                </svg>
              )}
            </button>
        </div>
      </div>
    </div>
  )
}
