/** The admin usage chart's data: months, oldest first, counted like the usage table, platform staff only. */
import { describe, expect, it } from 'vitest'
import { seededHarness } from '../../test/harness'
import { USAGE_HISTORY_MONTHS, usageForPlatform, usageHistoryForPlatform, UseCaseError } from './index'

describe('usage over time for the platform team', () => {
  it('gives six months ending with this one, the last agreeing with the usage table', async () => {
    const h = await seededHarness()
    const admin = h.as('platform-admin')
    const months = await usageHistoryForPlatform(admin)
    expect(months).toHaveLength(USAGE_HISTORY_MONTHS)
    expect(months.map((month) => month.month)).toEqual([...months.map((month) => month.month)].sort())
    expect(months.at(-1)?.month).toBe(admin.now.toISOString().slice(0, 7))
    const table = await usageForPlatform(admin)
    expect(months.at(-1)).toMatchObject({ verifications: table.totals.verifications, screenings: table.totals.screenings })
    expect(JSON.stringify(months)).not.toMatch(/Demo|DEMO-/)
  })

  it('is refused to everyone but platform staff', async () => {
    const h = await seededHarness()
    for (const persona of ['owner', 'officer', 'agent', 'managed-officer'] as const) {
      await expect(usageHistoryForPlatform(h.as(persona))).rejects.toBeInstanceOf(UseCaseError)
    }
  })
})
