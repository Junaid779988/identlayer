import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { DEMO } from './demo'
import { chain, compare, GENESIS, groups } from './record'

const node = (text: string) => createHash('sha256').update(text).digest('hex')

describe('the record on the home page', () => {
  it('chains SHA-256 over the previous fingerprint and the words of each row', async () => {
    const links = await chain(DEMO.spine)
    let prev = GENESIS
    DEMO.spine.forEach((row, index) => {
      const hash = node(`${prev}\n${row.time}\n${row.who}\n${row.what}`)
      expect(links[index]).toEqual({ prev, hash })
      prev = hash
    })
  })

  it('marks the changed row and leaves every later row unproven', async () => {
    const written = await chain(DEMO.spine)
    const changed = DEMO.spine.map((row, index) => (index === DEMO.tamper.row ? { ...row, time: DEMO.tamper.time } : row))
    const checks = compare(written, await chain(changed))
    expect(checks).toEqual(['matches', 'matches', 'matches', 'changed', 'unproven', 'unproven', 'unproven'])
    expect(compare(written, written).every((check) => check === 'matches')).toBe(true)
  })

  it('prints fingerprints in groups of eight', () => {
    expect(groups('a'.repeat(64), 2)).toBe('aaaaaaaa aaaaaaaa')
  })
})
