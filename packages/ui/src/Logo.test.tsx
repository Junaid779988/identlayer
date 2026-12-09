import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Logo } from './Logo'

describe('Logo', () => {
  it('is a named image that is never mirrored and needs no font', () => {
    const out = renderToStaticMarkup(<Logo />)
    expect(out).toContain('role="img"')
    expect(out).toContain('dir="ltr"')
    expect(out).toMatch(/<title id="[^"]+">identlayer<\/title>/)
    expect(out).not.toContain('<text')
    expect(out).not.toContain('font-family')
  })

  it('draws the mark alone in a square box and switches to the small drawing under 24 px', () => {
    expect(renderToStaticMarkup(<Logo variant="mark" size={32} />)).toContain('viewBox="0 0 64 64"')
    expect(renderToStaticMarkup(<Logo variant="mark" size={16} />)).toContain('viewBox="0 0 16 16"')
  })

  it('uses one colour in the ink and white tones', () => {
    const white = renderToStaticMarkup(<Logo tone="white" />)
    expect(white.match(/fill="#ffffff"/g)).toHaveLength(2)
    expect(renderToStaticMarkup(<Logo tone="ink" />)).not.toContain('cobalt')
  })

  it('is hidden from assistive technology when the title is empty', () => {
    const out = renderToStaticMarkup(<Logo title="" />)
    expect(out).toContain('aria-hidden="true"')
    expect(out).not.toContain('<title')
  })
})
