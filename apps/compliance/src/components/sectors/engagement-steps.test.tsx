/**
 * A provider staff step's mark (icons pass, 10 December 2026): a status tone
 * takes its own brief 6.3 icon through `statusIcon`; "To do" and "Not needed"
 * are plain and use neither check-circle nor x-circle. Before it "Not needed"
 * drew check-circle and "Not confirmed" the retry arrow.
 */
import { statusIcon } from '@identlayer/ui'
import { CircleMinus } from 'lucide-react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { IdentityTag, STEP_LOOK, StepTag, type SectorT } from './engagement'

const t = ((key: string) => `[${key}]`) as unknown as SectorT

describe('staff step marks', () => {
  it('maps each step to its tone and icon', () => {
    expect(STEP_LOOK.done).toEqual({ tone: 'cleared', Icon: statusIcon.cleared })
    expect(STEP_LOOK.try_again).toEqual({ tone: 'declined', Icon: statusIcon.declined })
    expect(STEP_LOOK.not_needed).toEqual({ tone: 'plain', Icon: CircleMinus })
    expect(STEP_LOOK.open.tone).toBe('plain')
    const statusIcons = new Set(Object.values(statusIcon))
    expect(statusIcons.has(STEP_LOOK.open.Icon)).toBe(false)
    expect(statusIcons.has(STEP_LOOK.not_needed.Icon)).toBe(false)
  })

  it('renders "Not needed" plain with a minus and "Not confirmed" with x-circle', () => {
    const notNeeded = renderToString(<StepTag t={t} label="Owners" step="not_needed" />)
    expect(notNeeded).toContain('bg-mist')
    expect(notNeeded).toContain('lucide-circle-minus')
    expect(notNeeded).not.toContain('lucide-circle-check')
    const notConfirmed = renderToString(<StepTag t={t} label="Identity" step="try_again" />)
    expect(notConfirmed).toContain('bg-declined-50')
    expect(notConfirmed).toContain('lucide-circle-x')
    expect(notConfirmed).not.toContain('lucide-rotate-ccw')
  })

  it('gives every status tint on the identity tag the icon of that status (review pass)', () => {
    /* Brief 6.3: On hold is pause-circle. "Waiting for result" sat on the hold tint with a dashed circle. */
    const icons = { cleared: 'lucide-circle-check', hold: 'lucide-circle-pause', declined: 'lucide-circle-x' } as const
    const tints = { cleared: 'bg-cleared-50', hold: 'bg-hold-50', declined: 'bg-declined-50' } as const
    for (const identity of ['not_started', 'pending', 'passed', 'failed'] as const) {
      const out = renderToString(<IdentityTag t={t} identity={identity} />)
      for (const status of ['cleared', 'hold', 'declined'] as const) {
        if (out.includes(tints[status])) expect(out, identity).toContain(icons[status])
      }
    }
    expect(renderToString(<IdentityTag t={t} identity="pending" />)).toContain('bg-hold-50')
  })
})
