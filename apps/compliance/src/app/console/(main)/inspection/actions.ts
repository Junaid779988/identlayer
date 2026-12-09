'use server'

import { runAction } from '@/server/action'
import { exportInspectionPack, type ExportInspectionPackInput } from '@/server/usecases'

/** "Export inspection pack". The use-case decides who may: the named officer or deputy only. */
export async function exportInspectionPackAction(input: ExportInspectionPackInput) {
  return runAction({ surface: 'console', revalidate: ['/console/inspection'] }, async (ctx) => {
    const exported = await exportInspectionPack(ctx, input)
    return { packId: exported.packId }
  })
}
