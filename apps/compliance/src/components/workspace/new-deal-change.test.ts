/**
 * The new-deal wizard's review buttons (brief 17 and CLAUDE.md rule 7:
 * sentence case). They read "Change Property" when they were filled with the
 * step's title ("Property"); each is now a whole phrase of its own.
 */
import { describe, expect, it } from 'vitest'
import workspace from '../../messages/en/workspace.json'

describe('the wizard review buttons', () => {
  it('say "Change property", "Change payment" and "Change parties", in sentence case', () => {
    expect(workspace.dealNew.change).toEqual({ property: 'Change property', payment: 'Change payment', parties: 'Change parties' })
    for (const [step, label] of Object.entries(workspace.dealNew.change)) {
      expect(label).toBe(`Change ${workspace.dealNew.steps[step as keyof typeof workspace.dealNew.change].toLowerCase()}`)
      expect(label.slice(1)).toBe(label.slice(1).toLowerCase())
    }
  })
})
