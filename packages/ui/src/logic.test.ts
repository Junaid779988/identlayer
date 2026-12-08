import { describe, expect, it } from 'vitest'
import { isPaletteShortcut } from './CommandPalette'
import { deadlineTone } from './DeadlineChip'
import { shortHash, sortNewestFirst } from './FileSpine'
import { fileMatchesAccept, formatFileSize } from './UploadTile'

describe('deadlineTone', () => {
  it('is calm with 3 or more business days left', () => {
    expect(deadlineTone(3)).toBe('calm')
    expect(deadlineTone(10)).toBe('calm')
  })
  it('turns to hold at 2 or fewer', () => {
    expect(deadlineTone(2)).toBe('hold')
    expect(deadlineTone(1)).toBe('hold')
  })
  it('turns to declined at 0 or overdue', () => {
    expect(deadlineTone(0)).toBe('declined')
    expect(deadlineTone(-4)).toBe('declined')
    expect(deadlineTone(Number.NaN)).toBe('declined')
  })
})

describe('sortNewestFirst', () => {
  it('orders by time, newest first, without changing the input', () => {
    const input = [
      { id: 'a', at: '2026-03-02T09:58:00Z' },
      { id: 'c', at: new Date('2026-03-02T10:42:00Z') },
      { id: 'b', at: '2026-03-02T10:31:00Z' },
    ]
    expect(sortNewestFirst(input).map((e) => e.id)).toEqual(['c', 'b', 'a'])
    expect(input.map((e) => e.id)).toEqual(['a', 'c', 'b'])
  })
  it('keeps the given order for equal times', () => {
    const at = '2026-03-02T10:00:00Z'
    expect(sortNewestFirst([{ id: 'x', at }, { id: 'y', at }]).map((e) => e.id)).toEqual(['x', 'y'])
  })
})

describe('shortHash', () => {
  it('keeps 8 characters', () => {
    expect(shortHash('a91f03c2d4e5f60718293a4b5c6d7e8f')).toBe('a91f03c2')
  })
})

describe('fileMatchesAccept', () => {
  const pdf = { name: 'Passport.PDF', type: 'application/pdf' }
  const png = { name: 'photo.png', type: 'image/png' }
  it('accepts everything with no list', () => {
    expect(fileMatchesAccept(pdf, undefined)).toBe(true)
  })
  it('matches extensions, wildcards and exact types', () => {
    expect(fileMatchesAccept(pdf, '.pdf')).toBe(true)
    expect(fileMatchesAccept(png, 'image/*')).toBe(true)
    expect(fileMatchesAccept(pdf, 'image/*, application/pdf')).toBe(true)
    expect(fileMatchesAccept(png, '.pdf,.jpg')).toBe(false)
  })
})

describe('formatFileSize', () => {
  it('formats bytes, KB and MB', () => {
    expect(formatFileSize(512)).toBe('512 B')
    expect(formatFileSize(1536)).toBe('1.5 KB')
    expect(formatFileSize(204800)).toBe('200 KB')
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB')
  })
})

describe('isPaletteShortcut', () => {
  it('matches Cmd+K and Ctrl+K only', () => {
    expect(isPaletteShortcut({ key: 'k', metaKey: true, ctrlKey: false })).toBe(true)
    expect(isPaletteShortcut({ key: 'K', metaKey: false, ctrlKey: true })).toBe(true)
    expect(isPaletteShortcut({ key: 'k', metaKey: false, ctrlKey: false })).toBe(false)
    expect(isPaletteShortcut({ key: 'j', metaKey: true, ctrlKey: false })).toBe(false)
  })
})

describe('focus ring', () => {
  it('sets the outline style itself, so the ring is never left at none', async () => {
    const { focusRing } = await import('./cx')
    const classes = focusRing.split(' ')
    expect(classes).toContain('focus-visible:outline-solid')
    expect(classes).toContain('focus-visible:outline-2')
    expect(classes).toContain('focus-visible:outline-offset-2')
    expect(classes).toContain('focus-visible:outline-cobalt-500')
    expect(classes).not.toContain('outline-none')
  })
})
