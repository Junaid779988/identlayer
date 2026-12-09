'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { issueBuyerFile, shareBuyerFile, withdrawBuyerFileShare } from '@/server/usecases'

/**
 * The officer's buyer file actions, for the console party page. Each is bound
 * to the record it is about; who may act is decided by the console gate and
 * then by the use-case (the named officer only).
 */
const paths = (partyId: string) => ['/console', `/console/parties/${partyId}`]
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** "Issue buyer file". */
export async function issueBuyerFileAction(dealId: string, partyId: string, _values: FormValues) {
  return runAction({ surface: 'console', revalidate: paths(partyId) }, async (ctx) => {
    const issued = await issueBuyerFile(ctx, { dealId, partyId })
    return { fileNumber: issued.fileNumber }
  })
}

/** "Share with developer". */
export async function shareBuyerFileAction(fileId: string, partyId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: paths(partyId) }, async (ctx) => {
    await shareBuyerFile(ctx, { fileId, toOrgId: text(values['developer']) })
    return { shared: true as const }
  })
}

/** "Withdraw sharing". */
export async function withdrawShareAction(shareId: string, partyId: string, _values: FormValues) {
  return runAction({ surface: 'console', revalidate: paths(partyId) }, async (ctx) => {
    await withdrawBuyerFileShare(ctx, { shareId })
    return { withdrawn: true as const }
  })
}
