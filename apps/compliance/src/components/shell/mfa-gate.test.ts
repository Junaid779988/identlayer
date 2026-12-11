import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import common from '../../messages/en/common.json'
import { mfaGateWords } from './mfa-gate'

describe('the second-factor gate', () => {
  it('says "Set up your authenticator app" until a factor exists, and "Enter your code" only after', () => {
    const words = (step: Parameters<typeof mfaGateWords>[0]) => {
      const keys = mfaGateWords(step)
      return { body: common.notForYou[keys.body], action: common.notForYou[keys.action] }
    }
    expect(words('enrol').action).toBe('Set up your authenticator app')
    expect(words(null).action).toBe('Set up your authenticator app')
    // Question 249: at `done` the gate falls through to set-up until the owner says otherwise; only `verify` asks for a code.
    expect(words('done').action).toBe('Set up your authenticator app')
    expect(words('done').body).toBe(words('enrol').body)
    for (const step of ['enrol', 'done', null] as const) expect(words(step).action).not.toBe('Enter your code')
    expect(words('verify').action).toBe('Enter your code')
    expect(words('enrol').body).not.toMatch(/Enter the code/)
    expect(words('verify').body).toMatch(/Enter the code from your authenticator app/)
  })

  it('reads the step from the second-factor view, not a fixed label', () => {
    const text = fs.readFileSync(path.join(import.meta.dirname, 'NotForYou.tsx'), 'utf8')
    expect(text).toMatch(/secondFactorView\(\)/)
    expect(text).toMatch(/mfaGateWords\(/)
    expect(text).not.toMatch(/t\('notForYou\.mfaAction'\)/)
  })
})
