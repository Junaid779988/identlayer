import { describe, expect, it } from 'vitest'
import { contrastOk, contrastRatio, parseHex, resolveBrandAccent } from './contrast'

describe('contrastOk', () => {
  it('accepts colours that carry white text at 4.5:1', () => {
    expect(contrastOk('#2E48D6')).toBe(true) // cobalt-600, 6.9:1
    expect(contrastOk('#15203a')).toBe(true)
    expect(contrastOk('#000')).toBe(true)
    expect(contrastOk('#3B5BFD')).toBe(true) // cobalt-500
    expect(contrastOk('0A6B5E')).toBe(true) // leading # is optional
  })

  it('rejects colours that are too light for white text', () => {
    expect(contrastOk('#ffffff')).toBe(false)
    expect(contrastOk('#FFEBB3')).toBe(false)
    expect(contrastOk('#F76707')).toBe(false) // bright orange, about 2.9:1
  })

  it('sits on the right side of the 4.5:1 line', () => {
    // #767676 is the lightest grey that passes against white (4.54:1); #777777 fails (4.48:1).
    expect(contrastOk('#767676')).toBe(true)
    expect(contrastOk('#777777')).toBe(false)
  })

  it('never accepts something that is not a hex colour', () => {
    for (const bad of ['', 'red', '#12', '#12345', '#gggggg', 'rgb(0,0,0)', '#1234567']) {
      expect(contrastOk(bad)).toBe(false)
    }
  })
})

describe('contrastRatio', () => {
  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 5)
  })
  it('returns null for invalid input', () => {
    expect(contrastRatio('nope', '#fff')).toBeNull()
  })
})

describe('parseHex', () => {
  it('expands short hex', () => {
    expect(parseHex('#0af')).toEqual({ r: 0, g: 170, b: 255 })
  })
})

describe('resolveBrandAccent', () => {
  it('uses the default when nothing is set', () => {
    expect(resolveBrandAccent(undefined)).toEqual({ status: 'default' })
    expect(resolveBrandAccent('  ')).toEqual({ status: 'default' })
  })
  it('applies a passing colour, normalised', () => {
    const result = resolveBrandAccent('#0A6')
    // #00aa66 is about 3.0:1, so it must fall back.
    expect(result.status).toBe('fallback')
    const ok = resolveBrandAccent(' 7A1F5C ')
    expect(ok).toMatchObject({ status: 'applied', accent: '#7a1f5c' })
  })
  it('reports why it fell back', () => {
    expect(resolveBrandAccent('#FFD400')).toMatchObject({ status: 'fallback', reason: 'low-contrast' })
    expect(resolveBrandAccent('gold')).toMatchObject({ status: 'fallback', reason: 'invalid', ratio: null })
  })
})
