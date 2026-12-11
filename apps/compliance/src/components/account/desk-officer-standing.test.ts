/**
 * Checks pass, 11 December 2026: the managed desk officer's standing on the
 * team page is a status pill (icon plus label), with its sentence beneath.
 * Every standing deskOfficerForOwner can give has a pill and a label, and the
 * page draws the pill from this table. The browser half is in
 * e2e/desk-decides.spec.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import { STATUSES } from '@identlayer/ui'
import { describe, expect, it } from 'vitest'
import workspace from '@/messages/en/workspace.json'
import { DESK_OFFICER_PILL, deskOfficerStanding, type DeskOfficerStanding } from './desk-officer-standing'

const STANDINGS: DeskOfficerStanding[] = ['approved', 'waiting', 'not_recorded', 'other_waiting', 'none', 'returned']
const words = (workspace as unknown as { team: { desk: { pill: Record<string, string>; standing: Record<string, string> } } }).team.desk

describe('the managed desk officer standing on the team page', () => {
  it('gives every standing a pill status and a short label, beside its sentence', () => {
    expect(Object.keys(DESK_OFFICER_PILL).sort()).toEqual([...STANDINGS].sort())
    for (const standing of STANDINGS) {
      expect(STATUSES).toContain(DESK_OFFICER_PILL[standing])
      expect(words.pill[standing], standing).toBeTruthy()
      expect(words.standing[standing], standing).toBeTruthy()
      expect(words.pill[standing]!.length, standing).toBeLessThan(words.standing[standing]!.length)
      expect(words.pill[standing], standing).not.toMatch(/\u2014/)
    }
  })

  it('reads cleared only when the desk officer may decide, and a returned upload before the approval', () => {
    expect(STANDINGS.filter((standing) => DESK_OFFICER_PILL[standing] === 'cleared')).toEqual(['approved'])
    expect(deskOfficerStanding({ approval: 'none', returned: true })).toBe('returned')
    expect(deskOfficerStanding({ approval: 'waiting', returned: false })).toBe('waiting')
  })

  it('is drawn as a StatusPill on the team page, from this table', () => {
    const page = fs.readFileSync(path.resolve(import.meta.dirname, '../../app/app/(main)/team/page.tsx'), 'utf8')
    const section = page.slice(page.indexOf('id="desk-officer"'), page.indexOf('id="members"'))
    expect(section).toContain('<StatusPill')
    expect(section).toContain('DESK_OFFICER_PILL[deskOfficerStanding(desk)]')
    expect(section).toContain('team.desk.pill.')
  })
})
