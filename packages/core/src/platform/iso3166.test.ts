import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { alphaThreeFor, ISO_3166_1 } from './iso3166'

/* The file the table was copied from (iso-codes 4.16.0), where the machine has it. */
const SOURCE = '/usr/share/iso-codes/json/iso_3166-1.json'

describe('ISO 3166-1 table', () => {
  it('holds the 249 rows of iso-codes 4.16.0, each code once', () => {
    expect(ISO_3166_1).toHaveLength(249)
    expect(new Set(ISO_3166_1.map(([alpha2]) => alpha2)).size).toBe(249)
    expect(new Set(ISO_3166_1.map(([, alpha3]) => alpha3)).size).toBe(249)
    for (const [alpha2, alpha3, name] of ISO_3166_1) {
      expect(alpha2).toMatch(/^[A-Z]{2}$/)
      expect(alpha3).toMatch(/^[A-Z]{3}$/)
      expect(name.length).toBeGreaterThan(0)
    }
  })

  it('is sorted by alpha-2 code', () => {
    const codes = ISO_3166_1.map(([alpha2]) => alpha2)
    expect(codes).toEqual([...codes].sort())
  })

  it.skipIf(!existsSync(SOURCE))('matches the iso-codes file row for row', () => {
    const source = (JSON.parse(readFileSync(SOURCE, 'utf8')) as { '3166-1': Array<{ alpha_2: string; alpha_3: string; name: string }> })['3166-1']
    const fromSource = source.map((row) => [row.alpha_2, row.alpha_3, row.name] as const).sort((a, b) => a[0].localeCompare(b[0]))
    expect(ISO_3166_1.map((row) => [...row])).toEqual(fromSource.map((row) => [...row]))
  })
})

describe('alphaThreeFor', () => {
  it('gives the alpha-3 code of an assigned code', () => {
    expect(alphaThreeFor('AE')).toBe('ARE')
    expect(alphaThreeFor('GB')).toBe('GBR')
    expect(alphaThreeFor('DE')).toBe('DEU')
    expect(alphaThreeFor('SA')).toBe('SAU')
  })

  it('reads letter case and surrounding spaces leniently', () => {
    expect(alphaThreeFor(' ae ')).toBe('ARE')
  })

  it('answers null for a code the standard does not assign, rather than guess', () => {
    expect(alphaThreeFor('XK')).toBeNull()
    expect(alphaThreeFor('UK')).toBeNull()
    expect(alphaThreeFor('ZZ')).toBeNull()
  })

  it('answers null for anything that is not two letters', () => {
    for (const value of ['', 'A', 'ARE', 'A1', '12', null, undefined]) expect(alphaThreeFor(value)).toBeNull()
  })
})
