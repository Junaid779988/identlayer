import { recentMonthPeriods } from '@identlayer/core'
import type { Ctx } from './_ctx'
import { requirePlatformStaff } from './platformAdmin'

/** How many months the admin usage chart shows, the current one included. */
export const USAGE_HISTORY_MONTHS = 6

export interface UsageMonth {
  /** `YYYY-MM`, UTC, like the usage table's period. */
  month: string
  from: string
  verifications: number
  screenings: number
}

/**
 * Verifications and screenings across every brokerage, per calendar month,
 * for the last USAGE_HISTORY_MONTHS months, oldest first. Counted the same way
 * as the usage table (usageByOrganisation on each month), so the current
 * month's bar and the table's total agree. Counts only: no cost is shown here,
 * because the unit costs are not set (open question 61).
 */
export async function usageHistoryForPlatform(ctx: Ctx): Promise<UsageMonth[]> {
  requirePlatformStaff(ctx)
  const months: UsageMonth[] = []
  for (const period of recentMonthPeriods(ctx.now, USAGE_HISTORY_MONTHS)) {
    const rows = await ctx.system.usageByOrganisation({ from: period.from, to: period.to })
    months.push({
      month: period.month,
      from: period.from,
      verifications: rows.reduce((sum, row) => sum + row.verifications, 0),
      screenings: rows.reduce((sum, row) => sum + row.screenings, 0),
    })
  }
  return months
}
