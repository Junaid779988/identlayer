import { describe, expect, it } from 'vitest'
import { FLAGS, flagOn } from './flags'

describe('feature flags', () => {
  it('are off by default', () => {
    for (const flag of Object.keys(FLAGS) as (keyof typeof FLAGS)[]) {
      expect(flagOn(flag, 'org-demo-estates', {})).toBe(false)
      expect(flagOn(flag, 'org-real-brokerage', {})).toBe(false)
    }
  })

  it('turn on for demo organisations only, and only with the value demo', () => {
    const env = { IDENTLAYER_FLAG_REUSABLE_IDENTITY: 'demo' }
    expect(flagOn('reusableIdentity', 'org-demo-estates', env)).toBe(true)
    expect(flagOn('reusableIdentity', 'org-demo-realty', env)).toBe(true)
    expect(flagOn('reusableIdentity', 'org-0f3a9c', env)).toBe(false)
    for (const value of ['1', 'true', 'on', 'all', 'DEMO']) {
      expect(flagOn('reusableIdentity', 'org-demo-estates', { IDENTLAYER_FLAG_REUSABLE_IDENTITY: value })).toBe(false)
    }
  })
})
