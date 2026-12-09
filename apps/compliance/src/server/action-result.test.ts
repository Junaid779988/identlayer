import { describe, expect, it } from 'vitest'
import { toActionResult } from './action-result'
import { UseCaseError } from './usecases/_ctx'

describe('toActionResult', () => {
  it('returns the data of a use-case that worked', async () => {
    expect(await toActionResult(async () => ({ id: 'x' }))).toEqual({ ok: true, data: { id: 'x' } })
  })

  it('keeps the code, message and details of a use-case error', async () => {
    const result = await toActionResult(async () => {
      throw new UseCaseError('blocked', 'This cannot proceed yet', ['One item is missing.'])
    })
    expect(result).toEqual({ ok: false, code: 'blocked', message: 'This cannot proceed yet', details: ['One item is missing.'] })
  })

  it('shows nothing of an unexpected error, and hands it to the logger', async () => {
    const seen: unknown[] = []
    const result = await toActionResult(async () => {
      throw new Error('row 17 of parties: Demo Buyer Novak, DEMO-PASSPORT-1')
    }, (error) => seen.push(error))
    expect(result).toEqual({ ok: false, code: 'error', message: 'Something went wrong on our side. Try again.', details: [] })
    expect(JSON.stringify(result)).not.toContain('Novak')
    expect(seen).toHaveLength(1)
  })

  it('lets a Next redirect or not-found pass through', async () => {
    const redirect = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/sign-in;307;' })
    await expect(toActionResult(async () => { throw redirect })).rejects.toBe(redirect)
  })
})
