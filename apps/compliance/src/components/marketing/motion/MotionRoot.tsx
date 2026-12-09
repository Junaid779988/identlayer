'use client'

/**
 * The marketing site's one shared motion island. Mounted once in the
 * marketing layout, it renders nothing and runs two small jobs:
 *
 * 1. Reveal: every `[data-rv]` gets `is-in` when 25% of it is on screen
 *    (root margin -8% at the bottom), once, never again on scroll up.
 * 2. Play on view: every graphic marked `play` (`[data-g-play]`) that starts
 *    below the fold is set to its empty state, then played to finished when
 *    it scrolls into view. One already on screen stays finished: nothing
 *    blinks out.
 *
 * With reduced motion it does neither and every element stays finished.
 */
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { fmt } from './ease'
import { GRAPHICS, varsAt, type GraphicName } from '../graphics/timelines'

export function paint(node: HTMLElement, vars: Record<string, number>) {
  for (const key in vars) node.style.setProperty(key, fmt(vars[key] ?? 0))
}

export function MotionRoot() {
  const pathname = usePathname()
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.querySelectorAll('[data-rv]').forEach((node) => node.classList.add('is-in'))
      return
    }
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-in')
          reveal.unobserve(entry.target)
        }
      },
      { threshold: 0.25, rootMargin: '0px 0px -8% 0px' },
    )
    document.querySelectorAll('[data-rv]:not(.is-in)').forEach((node) => reveal.observe(node))

    const frames = new Set<number>()
    const play = (node: HTMLElement) => {
      const name = node.dataset['g'] as GraphicName
      const seconds = Number.parseFloat(node.dataset['gPlay'] ?? '') || GRAPHICS[name].duration
      /* Start a little after the reveal, so the words lead and the picture follows. */
      const begin = performance.now() + 250
      const step = (now: number) => {
        const progress = Math.max(0, Math.min(1, (now - begin) / (seconds * 1000)))
        paint(node, varsAt(name, progress))
        if (progress < 1) frames.add(requestAnimationFrame(step))
      }
      frames.add(requestAnimationFrame(step))
    }
    const player = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          player.unobserve(entry.target)
          play(entry.target as HTMLElement)
        }
      },
      { threshold: 0.3, rootMargin: '0px 0px -8% 0px' },
    )
    document.querySelectorAll<HTMLElement>('[data-g-play]').forEach((node) => {
      if (node.getBoundingClientRect().top < window.innerHeight) return
      paint(node, varsAt(node.dataset['g'] as GraphicName, 0))
      player.observe(node)
    })
    return () => {
      reveal.disconnect()
      player.disconnect()
      frames.forEach((id) => cancelAnimationFrame(id))
    }
  }, [pathname])
  return null
}
