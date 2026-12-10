/**
 * Sign-up refuses an organisation name holding a web address or a refused
 * word (hardening pass, core nameRefusal). The form shows one message for
 * every invalid_input, which named only the email and the password, so a
 * refused name read as a mistake elsewhere (hardening review, 10 December
 * 2026). Both sign-up forms now name the rule.
 */
import { describe, expect, it } from 'vitest'
import auth from '../../messages/en/auth.json'

describe('the sign-up forms', () => {
  it('say an organisation name cannot hold a web address or words such as report or hold', () => {
    for (const text of [auth.signUp.errors.invalid_input, auth.signUp.service.errors.invalid_input]) {
      expect(text).toMatch(/organisation name/)
      expect(text).toMatch(/web address/)
      expect(text).toMatch(/report, hold or freeze/)
      expect(text.includes(String.fromCharCode(0x2014))).toBe(false)
    }
  })
})
