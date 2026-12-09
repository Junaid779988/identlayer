import { describe, expect, it } from 'vitest'
import { A4, arcToCubics, looksLikePdf, pdfDate, pdfNumber, pdfString, renderPdf, svgPathToPdf, textWidth, winAnsiCodes, wrapText, type PdfSpec } from './pdf'

const text = (bytes: Uint8Array): string => String.fromCharCode(...bytes)

const spec: PdfSpec = {
  width: A4.width,
  height: A4.height,
  info: { title: 'Demo file', subject: 'A test', keywords: 'demo', createdAt: '2026-12-09T06:00:00.000Z' },
  pages: [
    [
      { kind: 'text', x: 56, y: 80, text: 'Hello (Demo) \\ file', font: 'regular', size: 12, colour: [21, 32, 58] },
      { kind: 'rect', x: 56, y: 100, width: 200, height: 40, radius: 12, fill: [245, 247, 250] },
      { kind: 'line', x1: 56, y1: 150, x2: 300, y2: 150, colour: [230, 233, 239], lineWidth: 1 },
      { kind: 'path', d: 'M0 0H10V10Z', x: 56, y: 200, scale: 2, fill: [46, 72, 214] },
      { kind: 'link', x: 56, y: 220, width: 100, height: 12, url: 'https://example.test/f/IL-0000-0000-0000' },
    ],
  ],
}

describe('renderPdf', () => {
  it('writes a well-formed PDF whose cross-reference table points at every object', () => {
    const bytes = renderPdf(spec)
    expect(looksLikePdf(bytes)).toBe(true)
    const body = text(bytes)
    expect(body.endsWith('%%EOF\n')).toBe(true)
    const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(body)?.[1])
    expect(body.slice(startxref, startxref + 4)).toBe('xref')
    const offsets = [...body.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]))
    expect(offsets.length).toBeGreaterThan(5)
    offsets.forEach((offset, index) => expect(body.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`))
    for (const match of body.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
      const start = (match.index ?? 0) + match[0].length
      expect(body.slice(start + Number(match[1]), start + Number(match[1]) + 10)).toBe('\nendstream')
    }
  })

  it('gives the same bytes for the same spec, and different bytes for a different one', () => {
    expect(text(renderPdf(spec))).toBe(text(renderPdf(spec)))
    expect(text(renderPdf({ ...spec, info: { ...spec.info, createdAt: '2026-12-10T06:00:00.000Z' } }))).not.toBe(text(renderPdf(spec)))
  })

  it('escapes text, writes the standard fonts and the link', () => {
    const body = text(renderPdf(spec))
    expect(body).toContain('(Hello \\(Demo\\) \\\\ file) Tj')
    expect(body).toContain('/BaseFont /Helvetica ')
    expect(body).toContain('/BaseFont /Courier ')
    expect(body).toContain('/URI (https://example.test/f/IL-0000-0000-0000)')
    expect(body).toContain('/CreationDate (D:20261209060000Z)')
  })

  it('refuses a document with no pages', () => {
    expect(() => renderPdf({ ...spec, pages: [] })).toThrow()
  })
})

describe('text', () => {
  it('measures with the core font metrics', () => {
    expect(textWidth('A', 'regular', 10)).toBeCloseTo(6.67)
    expect(textWidth('A', 'bold', 10)).toBeCloseTo(7.22)
    expect(textWidth('abc', 'mono', 10)).toBeCloseTo(18)
  })

  it('wraps at spaces and breaks a word that cannot fit', () => {
    const lines = wrapText('one two three four five six seven', 'regular', 10, 60)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(textWidth(line, 'regular', 10)).toBeLessThanOrEqual(60)
    expect(lines.join(' ')).toBe('one two three four five six seven')
    const long = wrapText('a'.repeat(64), 'mono', 10, 120)
    expect(long.join('')).toBe('a'.repeat(64))
    expect(long.every((line) => line.length <= 20)).toBe(true)
  })

  it('maps typographic characters to plain ones and anything outside WinAnsi to a question mark', () => {
    expect(winAnsiCodes('’')).toEqual([39])
    expect(winAnsiCodes('é')).toEqual([0xe9])
    expect(winAnsiCodes('一')).toEqual([63])
    expect(pdfString('café')).toBe('(caf\\351)')
  })

  it('writes numbers and dates the way PDF reads them', () => {
    expect(pdfNumber(1.23456)).toBe('1.235')
    expect(pdfNumber(-0)).toBe('0')
    expect(pdfNumber(10)).toBe('10')
    expect(pdfDate('2026-12-09T06:00:00.000Z')).toBe('D:20261209060000Z')
    expect(() => pdfNumber(Number.NaN)).toThrow()
  })
})

describe('svg paths', () => {
  it('converts lines, curves and arcs to PDF operators', () => {
    expect(svgPathToPdf('M0 0H10V10L0 10Z')).toBe('0 0 m\n10 0 l\n10 10 l\n0 10 l\nh')
    expect(svgPathToPdf('M0 0Q5 10 10 0')).toContain(' c')
    expect(svgPathToPdf('M0 4A4 4 0 0 1 4 0')).toMatch(/^0 4 m\n[\d. -]+ c$/)
    expect(() => svgPathToPdf('M0 0S1 1 2 2')).toThrow()
  })

  it('ends an arc exactly where the path says', () => {
    const curves = arcToCubics([0, 4], 4, 4, 0, false, true, [4, 0])
    expect(curves).toHaveLength(1)
    expect(curves[0]?.[2]).toEqual([4, 0])
    /* A quarter circle's control points sit about 0.552 of the radius out. */
    expect(curves[0]?.[0][1]).toBeCloseTo(4 - 4 * 0.5523, 2)
    expect(arcToCubics([0, 0], 5, 5, 0, true, true, [0.01, 0]).length).toBeGreaterThan(2)
  })
})
