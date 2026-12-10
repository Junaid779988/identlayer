'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { copyProviderDocuments, retryOwnerLinks } from '@/server/usecases'

/**
 * The identity provider actions on the console's party page. Bound to the
 * party; the use-cases let only an officer or deputy prepare them, and
 * neither decides anything.
 */
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const paths = (partyId: string) => [`/console/parties/${partyId}`]

/** "Copy the documents from the provider": only for a report whose pack type asks for this party's documents. */
export async function copyProviderDocumentsAction(partyId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: paths(partyId) }, async (ctx) => {
    const copied = await copyProviderDocuments(ctx, { partyId, reportId: text(values['reportId']) })
    return { copied: copied.copied, missing: copied.missing.length }
  })
}

/** "Try the owner link again". */
export async function retryOwnerLinksAction(partyId: string, _values: FormValues) {
  return runAction({ surface: 'console', revalidate: paths(partyId) }, async (ctx) => {
    const result = await retryOwnerLinks(ctx, { partyId })
    return { linked: result.linked, failed: result.failed }
  })
}
