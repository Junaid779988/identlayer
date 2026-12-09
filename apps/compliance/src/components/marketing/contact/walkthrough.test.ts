import { describe, expect, it } from 'vitest'
import { checkWalkthrough, LIMITS } from './walkthrough'

const good = { name: '  Demo   Broker ', email: 'Demo.Broker@Example.com ', organisation: 'Demo Realty', licence: 'mainland', deals: '1,200', topics: '  Reports\nand owners  ' }

describe('checkWalkthrough', () => {
  it('accepts a complete request and tidies it', () => {
    const result = checkWalkthrough(good)
    expect(result).toEqual({
      ok: true,
      request: { name: 'Demo Broker', email: 'demo.broker@example.com', organisation: 'Demo Realty', licence: 'mainland', deals: 1200, topics: 'Reports\nand owners' },
    })
  })

  it('leaves the optional fields empty', () => {
    const result = checkWalkthrough({ ...good, deals: '', topics: '' })
    expect(result.ok && result.request.deals).toBeNull()
  })

  it('names every problem, by field', () => {
    const result = checkWalkthrough({ name: '', email: 'not an email', organisation: ' ', licence: 'moon', deals: '3.5', topics: 'x'.repeat(LIMITS.topics + 1) })
    expect(result).toEqual({ ok: false, problems: { name: 'missing', email: 'format', organisation: 'missing', licence: 'missing', deals: 'format', topics: 'long' } })
  })

  it('refuses values that are not text', () => {
    const result = checkWalkthrough({ name: 42, email: ['a@b.co'], organisation: null, licence: undefined })
    expect(result.ok).toBe(false)
  })

  it('refuses a name over the limit', () => {
    const result = checkWalkthrough({ ...good, name: 'a'.repeat(LIMITS.name + 1) })
    expect(result).toEqual({ ok: false, problems: { name: 'long' } })
  })
})
