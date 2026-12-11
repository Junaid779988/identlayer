/**
 * Desk pass (11 December 2026): the queue specimen (QueueRow, data.ts QUEUE)
 * and the record kinds section (RecordKinds.tsx) show one deal at one moment.
 * Before, the queue had Marina Gate 2, unit 1804 on hold with an undecided
 * partial match, while the spine of every kind of entry on the same deal had
 * the match called, the buyer cleared and a REAR draft prepared, and a cleared
 * "Unit 1804" row as well. This test failed on that.
 */
import { describe, expect, it } from 'vitest'
import { QUEUE } from './data'
import { en } from './en'

const UNIT = /\bunit 1804\b/i

describe('the queue specimen and the record kinds at the same moment', () => {
  it('names unit 1804 in one queue row only, the record kinds deal', () => {
    const rows = QUEUE.filter((item) => UNIT.test(en.queue[item.key].title))
    expect(rows.map((item) => item.key)).toEqual(['marina'])
    expect(en.record.kinds.note).toContain(en.queue.marina.title)
  })

  it('shows the deal in progress, as the officer reads it beside the spine, with the cleared buyer and the REAR draft', () => {
    const row = QUEUE.find((item) => item.key === 'marina')
    expect(row?.status).toBe('progress')
    expect(row?.party).toBe('Demo Holdings Ltd')
    const note = en.queue.marina.note
    expect(en.record.kinds.decision).toContain('Demo Holdings Ltd: cleared')
    expect(note).toContain('Demo Holdings Ltd cleared')
    expect(en.record.kinds.report).toContain('AED 60,000')
    expect(note).toContain('REAR draft ready for the cash payment of AED 60,000')
    /* The match is called (the spine's match decision), so the queue no longer calls it open. */
    expect(note).not.toMatch(/partial match/i)
  })

  it('adds up: the row amount is the transfer plus the cash payment the officer and agent views show', () => {
    expect(QUEUE.find((item) => item.key === 'marina')?.amount).toBe('AED 3,450,000')
  })

  it('still shows every status on the row cards', () => {
    expect(new Set(QUEUE.map((item) => item.status))).toEqual(new Set(['progress', 'hold', 'declined', 'cleared']))
  })
})
