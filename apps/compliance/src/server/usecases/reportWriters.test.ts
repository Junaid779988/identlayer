/**
 * Open question 97: who writes a report. Every use-case that creates or
 * changes a report (flagSuspicion, recordMatchDecision, markReportReady,
 * markReportFiled) starts with requireNamedOfficer, so the owner reads reports
 * and writes none, in local mode as in supabase mode (where
 * `app.can_write_reports` refuses the owner as well). The local store
 * underneath is looser (an owner passes `callerSeesOfficerOnly`), which no
 * path a person reaches uses. The system's own drafts are written as the
 * officer, the deputy or a named desk officer, never the owner (officerReader,
 * ../system.ts, since the writer pass of 11 December 2026; tested in
 * ../report-writer-officer-only.integration.test.ts and
 * ../report-writer.postgres.test.ts). This holds the use-case side so the
 * question's text stays true.
 */
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { flagSuspicion, markReportFiled, markReportReady, recordMatchDecision, reportsForOfficer, UseCaseError } from './index'
import { UNREAD_ENTRY } from '../../test/entry-read'

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

describe('who writes a report (question 97)', () => {
  it('lets the owner read reports and refuses every report write', async () => {
    const owner = h.as('owner')
    const before = await reportsForOfficer(owner)
    const draft = before.drafts[0]
    expect(draft).toBeDefined()
    const reportId = draft?.id ?? ''

    expect(await code(markReportReady(owner, { reportId }))).toBe('not_permitted')
    expect(await code(markReportFiled(owner, { reportId, goamlReference: 'DEMO-REF-97', filedOn: '2026-12-09' }))).toBe('not_permitted')
    expect(await code(flagSuspicion(owner, { reportType: 'STR', dealId: h.seed.deals.creekVista, reason: 'Demo grounds' }))).toBe('not_permitted')
    expect(
      await code(recordMatchDecision(owner, { partyId: 'any', listEntryReference: 'DEMO-ENTRY', listEntryHash: UNREAD_ENTRY, decision: 'confirmed', reason: 'Demo reason', dealId: null })),
    ).toBe('not_permitted')

    const after = await reportsForOfficer(owner)
    expect(after.drafts.map((item) => item.id).sort()).toEqual(before.drafts.map((item) => item.id).sort())
    expect(after.ready).toEqual(before.ready)
    expect(after.filed).toEqual(before.filed)
  })

  it('gates every use-case that writes a report with requireNamedOfficer', () => {
    /*
     * Every file under src, not only the use-case folder, and any way of
     * reaching the store (`ctx.store.reports`, a destructured `store.reports`,
     * a helper's own variable). The one other writer allowed is the system's
     * automatic drafts in ../system.ts, which no person calls (question 97).
     */
    const src = path.resolve(import.meta.dirname, '..', '..')
    const files: string[] = []
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) files.push(full)
      }
    }
    walk(src)
    const write = /\b(reports|reportFilings)\s*\.\s*(insert|update|append|upsert|delete|remove)\s*\(/
    const writers = files.filter((file) => write.test(fs.readFileSync(file, 'utf8'))).map((file) => path.relative(src, file).split(path.sep).join('/'))
    expect(writers.sort()).toEqual([
      'server/system.ts',
      'server/usecases/flagSuspicion.ts',
      'server/usecases/markReportFiled.ts',
      'server/usecases/markReportReady.ts',
      'server/usecases/recordMatchDecision.ts',
    ])
    const ungated = writers
      .filter((name) => name.startsWith('server/usecases/'))
      .filter((name) => !/await requireNamedOfficer\(ctx\)/.test(fs.readFileSync(path.join(src, name), 'utf8')))
    expect(ungated).toEqual([])
  })
})
