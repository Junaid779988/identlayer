'use client'

/**
 * ScrollSequence: a pinned stage whose pictures are driven by how far the
 * reader has scrolled through a column of chapters beside it.
 *
 * Markup contract (server-rendered children):
 * - one element with `data-seq-stage`, made sticky by CSS (`.mk-seq-stage`)
 * - `steps` elements with `data-seq-chapter`, in reading order
 * - optionally, graphics with `drive={[from, to]}`, which run over that part
 *   of the sequence
 *
 * Progress `p` runs from 0 (the section is arriving) to `steps` (the last
 * chapter is centred). Chapter k is centred at p = k + 1. On wide screens
 * "centred" is the middle of the viewport; when the stage pins to the top
 * (narrow screens), it is just under the stage. The page always scrolls at
 * the reader's speed: nothing is hijacked.
 *
 * Writes on the root: the variables of timeline `name` at `p` (so cards can
 * be posed in CSS), and `--act` (0 to 1) on each chapter. With reduced motion
 * the pictures snap between resting states at the midpoint of each gap.
 */
import type { CSSProperties, ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { GRAPHICS, varsAt, type GraphicName } from '../graphics/timelines'
import { clamp01, fmt } from './ease'
import { paint } from './MotionRoot'

export function ScrollSequence({
  name,
  steps,
  className,
  style,
  id,
  labelledBy,
  children,
}: {
  name: GraphicName
  steps: number
  className?: string
  style?: CSSProperties
  id?: string
  labelledBy?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const stage = root.querySelector<HTMLElement>('[data-seq-stage]')
    const chapters = Array.from(root.querySelectorAll<HTMLElement>('[data-seq-chapter]'))
    const driven = Array.from(root.querySelectorAll<HTMLElement>('[data-g-range]'))
    const timeline = GRAPHICS[name]

    const progress = () => {
      const vh = window.innerHeight
      let anchor = vh * 0.5
      if (stage) {
        const box = stage.getBoundingClientRect()
        /* Pinned to the top: read the chapter in the space under the stage. */
        if (box.bottom < vh * 0.7 && box.top < vh * 0.25) anchor = box.bottom + (vh - box.bottom) * 0.45
      }
      /* A chapter's centre is the centre of its words, not of its box, which may be taller. */
      /* Children that are not shown at this width (display: none) have no box and are left out. */
      const d = chapters.map((chapter) => {
        const boxes = Array.from(chapter.children, (child) => child.getBoundingClientRect()).filter((box) => box.height > 0)
        const first = boxes[0] ?? chapter.getBoundingClientRect()
        const last = boxes[boxes.length - 1] ?? first
        return (first.top + last.bottom) / 2 - anchor
      })
      const first = d[0] ?? 0
      if (first >= 0) return clamp01(1 - first / (vh * 0.55))
      for (let i = 0; i < d.length - 1; i += 1) {
        const a = d[i] ?? 0
        const b = d[i + 1] ?? 0
        if (b >= 0) return i + 1 + -a / (b - a)
      }
      return steps
    }

    let queued = false
    const render = () => {
      queued = false
      let p = progress()
      if (reduce) p = Math.round(p)
      const share = p / steps
      root.style.setProperty('--seq', fmt(share))
      paint(root, timeline.at(share * timeline.duration, {}))
      chapters.forEach((chapter, i) => chapter.style.setProperty('--act', fmt(clamp01(1.5 - Math.abs(p - (i + 1)) * 2.4))))
      for (const node of driven) {
        const [from = 0, to = 1] = (node.dataset['gRange'] ?? '0,1').split(',').map(Number)
        paint(node, varsAt(node.dataset['g'] as GraphicName, clamp01((share - from) / (to - from || 1))))
      }
    }
    const onScroll = () => {
      if (queued) return
      queued = true
      requestAnimationFrame(render)
    }
    render()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [name, steps])
  return (
    <section ref={ref} id={id} aria-labelledby={labelledBy} className={className} style={style}>
      {children}
    </section>
  )
}
