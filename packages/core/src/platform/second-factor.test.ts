/** Who must use a second factor (brief, section 5). Moved from the app's access rules in the parity pass, 10 December 2026. */
import { describe, expect, it } from 'vitest'
import { ROLES } from './roles'
import { mfaSatisfied, roleRequiresMfa } from './second-factor'

describe('second factor', () => {
  it('every role but agent and viewer needs it (brief 5)', () => {
    expect(ROLES.filter(roleRequiresMfa)).toEqual(['owner', 'admin', 'officer', 'deputy_officer'])
    expect(roleRequiresMfa('agent')).toBe(false)
    expect(roleRequiresMfa('viewer')).toBe(false)
  })

  it('a role that needs it is satisfied only at aal2; the others at either level', () => {
    for (const role of ROLES) {
      expect(mfaSatisfied({ role, aal: 'aal2' })).toBe(true)
      expect(mfaSatisfied({ role, aal: 'aal1' })).toBe(!roleRequiresMfa(role))
    }
    expect(mfaSatisfied({ role: 'officer', aal: 'aal1' })).toBe(false)
    expect(mfaSatisfied({ role: 'viewer', aal: 'aal1' })).toBe(true)
  })
})
