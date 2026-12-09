import { describe, expect, it } from 'vitest'
import { UseCaseError } from '@/server/usecases'
import { recordId, recordOrNull } from './record'

describe('recordId', () => {
  it('decodes an id from the address', () => {
    expect(recordId('demo-00095')).toBe('demo-00095')
    expect(recordId('DEMO%2D1%20a')).toBe('DEMO-1 a')
  })

  it('keeps a broken escape as it is, so the use-case answers not_found instead of the page throwing', () => {
    expect(() => decodeURIComponent('%E0%A4%A')).toThrow()
    expect(recordId('%E0%A4%A')).toBe('%E0%A4%A')
    expect(recordId('%')).toBe('%')
  })
})

describe('recordOrNull', () => {
  it('turns not_found and invalid_input into null, and nothing else', async () => {
    expect(await recordOrNull(Promise.reject(new UseCaseError('not_found', 'x')))).toBeNull()
    expect(await recordOrNull(Promise.reject(new UseCaseError('invalid_input', 'x')))).toBeNull()
    await expect(recordOrNull(Promise.reject(new UseCaseError('not_permitted', 'x')))).rejects.toThrow()
    expect(await recordOrNull(Promise.resolve(1))).toBe(1)
  })
})
