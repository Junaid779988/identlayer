import { describe, expect, it } from 'vitest'
import { ManifestError, assertManifest, buildManifest, computeRootHash, verifyManifest } from './manifest'

const enc = (text: string) => new TextEncoder().encode(text)

function pack(): Map<string, Uint8Array> {
  return new Map([
    ['summary.json', enc('{"party":"Demo Buyer One"}')],
    ['documents/passport.pdf', enc('demo passport bytes')],
    ['documents/funds.pdf', enc('demo bank letter bytes')],
  ])
}

const sources = (files: Map<string, Uint8Array>) => [...files].map(([path, bytes]) => ({ path, bytes }))
const reader = (files: Map<string, Uint8Array>) => (path: string) => files.get(path) ?? null

describe('buildManifest', () => {
  it('lists entries sorted by path with size and hash', () => {
    const manifest = buildManifest(sources(pack()))
    expect(manifest.entries.map((e) => e.path)).toEqual(['documents/funds.pdf', 'documents/passport.pdf', 'summary.json'])
    expect(manifest.entries[2]?.size).toBe(26)
    expect(manifest.rootHash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('gives the same root hash whatever the input order', () => {
    const a = buildManifest(sources(pack()))
    const b = buildManifest(sources(pack()).reverse())
    expect(a.rootHash).toBe(b.rootHash)
    expect(computeRootHash([...a.entries].reverse())).toBe(a.rootHash)
  })

  it('refuses duplicate paths, empty packs and unsafe paths', () => {
    expect(() => buildManifest([])).toThrow(ManifestError)
    expect(() => buildManifest([{ path: 'a', bytes: enc('1') }, { path: 'a', bytes: enc('2') }])).toThrow(/twice/)
    expect(() => buildManifest([{ path: '../a', bytes: enc('1') }])).toThrow(/relative/)
    expect(() => buildManifest([{ path: '/a', bytes: enc('1') }])).toThrow(/relative/)
  })
})

describe('verifyManifest', () => {
  it('accepts an unchanged pack', async () => {
    const files = pack()
    expect(await verifyManifest(buildManifest(sources(files)), reader(files))).toEqual({ ok: true })
  })

  it('names the entry whose content changed', async () => {
    const files = pack()
    const manifest = buildManifest(sources(files))
    files.set('documents/passport.pdf', enc('demo passport bytez'))
    const check = await verifyManifest(manifest, reader(files))
    expect(check).toMatchObject({ ok: false, entry: 'documents/passport.pdf' })
  })

  it('names the entry whose size changed or that is missing', async () => {
    const files = pack()
    const manifest = buildManifest(sources(files))
    files.set('summary.json', enc('{}'))
    expect(await verifyManifest(manifest, reader(files))).toMatchObject({ ok: false, entry: 'summary.json' })
    const other = pack()
    other.delete('documents/funds.pdf')
    const check = await verifyManifest(manifest, async (path) => other.get(path) ?? null)
    expect(check).toMatchObject({ ok: false, entry: 'documents/funds.pdf' })
    if (!check.ok) expect(check.reason).toMatch(/missing/)
  })

  it('refuses a manifest whose entries were edited to fit new content', async () => {
    const files = pack()
    const manifest = buildManifest(sources(files))
    files.set('summary.json', enc('{"party":"Demo Buyer Two"}'))
    const forgedEntries = buildManifest(sources(files)).entries
    const check = await verifyManifest({ ...manifest, entries: forgedEntries }, reader(files))
    expect(check).toMatchObject({ ok: false, entry: null })
  })

  it('refuses a manifest with an entry removed', async () => {
    const files = pack()
    const manifest = buildManifest(sources(files))
    const check = await verifyManifest({ ...manifest, entries: manifest.entries.slice(1) }, reader(files))
    expect(check.ok).toBe(false)
  })

  it('throws from assertManifest with the entry name', async () => {
    const files = pack()
    const manifest = buildManifest(sources(files))
    files.set('documents/funds.pdf', enc('x'))
    await expect(assertManifest(manifest, reader(files))).rejects.toMatchObject({ name: 'ManifestError', entry: 'documents/funds.pdf' })
    await expect(assertManifest(buildManifest(sources(pack())), reader(pack()))).resolves.toBeUndefined()
  })
})
