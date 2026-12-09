import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Logo } from './Logo'

describe('Logo', () => {
  it('is a named image that needs no font', () => {
    const out = renderToStaticMarkup(<Logo />)
    expect(out).toContain('role="img"')
    expect(out).toMatch(/<title id="[^"]+">identlayer<\/title>/)
    expect(out).not.toContain('<text')
    expect(out).not.toContain('font-family')
  })

  it('draws the mark alone in a square box and switches to the small drawing under 24 px', () => {
    expect(renderToStaticMarkup(<Logo variant="mark" size={32} />)).toContain('viewBox="0 0 64 64"')
    expect(renderToStaticMarkup(<Logo variant="mark" size={16} />)).toContain('viewBox="0 0 16 16"')
  })

  it('is one colour in every tone', () => {
    const white = renderToStaticMarkup(<Logo tone="white" />)
    expect(white.match(/fill="#ffffff"/g)).toHaveLength(2)
    expect(renderToStaticMarkup(<Logo tone="ink" />)).not.toContain('cobalt')
    for (const tone of ['brand', 'ink'] as const) {
      const fills = new Set(renderToStaticMarkup(<Logo tone={tone} />).match(/fill="[^"]+"/g))
      expect(fills.size).toBe(1)
    }
  })

  it('keeps the lockup in proportion and the mark square', () => {
    expect(renderToStaticMarkup(<Logo size={40} />)).toMatch(/width="178" height="40"/)
    expect(renderToStaticMarkup(<Logo variant="mark" size={48} />)).toMatch(/width="48" height="48"/)
  })

  it('is hidden from assistive technology when the title is empty', () => {
    const out = renderToStaticMarkup(<Logo title="" />)
    expect(out).toContain('aria-hidden="true"')
    expect(out).not.toContain('<title')
  })
})
