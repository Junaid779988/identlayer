'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { screenAgainFromMonitoring } from '@/server/usecases'

/** "Screen again": every party whose last screening ran against an earlier version of a list. It decides nothing. */
export async function rescreenAction(_values: FormValues) {
  return runAction({ surface: 'console', revalidate: ['/console', '/console/queue', '/console/matches', '/console/monitoring'] }, (ctx) => screenAgainFromMonitoring(ctx))
}
