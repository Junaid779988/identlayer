import { describe, expect, it } from 'vitest'
import { checkNotify } from './notify'

describe('tell me when it is ready', () => {
  it('takes a plain email address and a kind of business that comes next', () => {
    expect(checkNotify({ email: ' Name@Firm.ae ', sector: 'dpms' })).toEqual({ ok: true, email: 'name@firm.ae', sector: 'dpms' })
  })

  it('refuses a missing or malformed address and an unknown kind of business', () => {
    expect(checkNotify({ email: '', sector: 'dpms' }).ok).toBe(false)
    expect(checkNotify({ email: 'name at firm', sector: 'csp' }).ok).toBe(false)
    expect(checkNotify({ email: 'name@firm.ae', sector: 'real_estate' }).ok).toBe(false)
  })
})
