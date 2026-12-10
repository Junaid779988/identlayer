import { describe, expect, it } from 'vitest'
import {
  buyerFilePdfPages,
  fileNumberFor,
  fileNumberMatches,
  normaliseFileNumber,
  normaliseRootHash,
  pdfRenditionManifest,
  renderBuyerFilePdf,
  rootHashNamedInPdf,
  ROOT_HASH_MARKER,
  type BuyerFilePdfModel,
} from './buyer-file'
import { sha256Hex } from './hash'
import { A4 } from './pdf'

const ROOT = sha256Hex('demo buyer file')

const model: BuyerFilePdfModel = {
  fileNumber: fileNumberFor(ROOT),
  rootHash: ROOT,
  createdAt: '2026-12-09T06:00:00.000Z',
  logo: { mark: 'M0 0H64V64H0Z', word: 'M70 0H400V64H70Z', width: 401, height: 80 },
  documentLabel: 'Buyer file',
  fileNumberLabel: 'File number',
  title: 'Demo Buyer Haddad',
  subtitle: 'Marina Gate 2, unit 1203. Through Demo Realty.',
  status: { label: 'Cleared', tone: 'cleared' },
  facts: [
    { label: 'File number', value: fileNumberFor(ROOT) },
    { label: 'Issued', value: '9 December 2026' },
    { label: 'Brokerage', value: 'Demo Realty' },
    { label: 'Property', value: 'Marina Gate 2, unit 1203' },
  ],
  checksTitle: 'What was checked',
  checks: [
    { label: 'Identity', state: 'Done', done: true },
    { label: 'Owners', state: 'Not needed', done: false },
  ],
  officerTitle: 'Officer',
  officerLine: 'Cleared by Sara Demo, the named compliance officer, on 9 December 2026.',
  integrityTitle: 'How to check this file',
  integrityBody: 'Open the address below or upload this PDF.',
  rootHashLabel: 'Root hash',
  contentsLabel: 'Contents',
  entries: [{ path: 'summary.json', detail: '312 bytes' }],
  verifyLabel: 'Check it at',
  verifyUrl: 'https://example.test/f/IL-0000-0000-0000',
  footer: 'Issued with identlayer.',
  pageLabel: 'Page {page} of {pages}',
  metaTitle: 'Buyer file',
  metaSubject: 'Buyer file issued by Demo Realty',
}

describe('file numbers and root hashes', () => {
  it('names a file by the start of its root hash', () => {
    expect(fileNumberFor('3f2a91c07b4e' + '0'.repeat(52))).toBe('IL-3F2A-91C0-7B4E')
    expect(() => fileNumberFor('not a hash')).toThrow()
    expect(fileNumberMatches(fileNumberFor(ROOT), ROOT)).toBe(true)
    expect(fileNumberMatches('IL-0000-0000-0000', ROOT)).toBe(false)
  })

  it('reads a file number or root hash however it was typed', () => {
    expect(normaliseFileNumber(' il-3f2a-91c0-7b4e ')).toBe('IL-3F2A-91C0-7B4E')
    expect(normaliseFileNumber('3F2A91C07B4E')).toBe('IL-3F2A-91C0-7B4E')
    expect(normaliseFileNumber('IL-3F2A-91C0')).toBeNull()
    expect(normaliseFileNumber('IL-ZZZZ-91C0-7B4E')).toBeNull()
    expect(normaliseRootHash(`  ${ROOT.slice(0, 32)}\n${ROOT.slice(32).toUpperCase()} `)).toBe(ROOT)
    expect(normaliseRootHash('abc')).toBeNull()
  })
})

describe('the buyer file PDF', () => {
  it('draws the brokerage logo above the title on the first page only, in its own shape', () => {
    const image = { pixelWidth: 200, pixelHeight: 100, colourSpace: 'DeviceRGB' as const, filter: 'FlateDecode' as const, data: new Uint8Array([1, 2, 3]), alpha: null }
    const pages = buyerFilePdfPages({ ...model, brokerageLogo: image })
    const drawn = pages.flat().filter((op) => op.kind === 'image')
    expect(drawn).toHaveLength(1)
    expect(drawn[0]).toMatchObject({ width: 88, height: 44 })
    expect(pages[0]?.some((op) => op.kind === 'image')).toBe(true)
    expect(buyerFilePdfPages(model).flat().some((op) => op.kind === 'image')).toBe(false)
  })

  it('is the same bytes every time for the same model', () => {
    expect(sha256Hex(renderBuyerFilePdf(model))).toBe(sha256Hex(renderBuyerFilePdf(model)))
    expect(sha256Hex(renderBuyerFilePdf({ ...model, title: 'Demo Buyer Other' }))).not.toBe(sha256Hex(renderBuyerFilePdf(model)))
  })

  it('carries the file number, the root hash, the address and the officer, and names its root hash once', () => {
    const bytes = renderBuyerFilePdf(model)
    const body = String.fromCharCode(...bytes)
    expect(body).toContain(model.fileNumber)
    expect(body).toContain(ROOT.slice(0, 32))
    expect(body).toContain(ROOT.slice(32))
    expect(body).toContain('/URI (https://example.test/f/IL-0000-0000-0000)')
    expect(body).toContain('Sara Demo')
    expect(rootHashNamedInPdf(bytes)).toBe(ROOT)
  })

  it('names no root hash for a PDF that carries none, or two', () => {
    expect(rootHashNamedInPdf(new TextEncoder().encode('%PDF-1.7 nothing here'))).toBeNull()
    const two = new TextEncoder().encode(`${ROOT_HASH_MARKER}${ROOT} ${ROOT_HASH_MARKER}${sha256Hex('other')}`)
    expect(rootHashNamedInPdf(two)).toBeNull()
  })

  it('finds a PDF by its own manifest, and one changed byte gives another', () => {
    const bytes = renderBuyerFilePdf(model)
    const changed = bytes.slice()
    const at = changed.length - 200
    changed[at] = (changed[at] ?? 0) ^ 1
    expect(pdfRenditionManifest(bytes).rootHash).toBe(pdfRenditionManifest(bytes.slice()).rootHash)
    expect(pdfRenditionManifest(changed).rootHash).not.toBe(pdfRenditionManifest(bytes).rootHash)
  })

  it('keeps everything on the page, inside the margins', () => {
    const pages = buyerFilePdfPages(model)
    expect(pages).toHaveLength(1)
    for (const op of pages[0] ?? []) {
      if (op.kind !== 'text') continue
      expect(op.x, op.text).toBeGreaterThanOrEqual(56)
      expect(op.y, op.text).toBeLessThan(A4.height - 30)
    }
  })

  it('moves to a second page when the content is long, with the page count on each', () => {
    const long = { ...model, checks: Array.from({ length: 30 }, (_, index) => ({ label: `Check ${index}`, state: 'Done', done: true })) }
    const pages = buyerFilePdfPages(long)
    expect(pages.length).toBeGreaterThan(1)
    const labels = pages.map((page) => page.find((op) => op.kind === 'text' && op.text.startsWith('Page ')))
    expect(labels.map((op) => (op?.kind === 'text' ? op.text : ''))).toEqual(pages.map((_, index) => `Page ${index + 1} of ${pages.length}`))
  })
})
