/**
 * Shared by the compliance programme use-cases (business risk assessment,
 * policies, training). The records live in the append-only risk assessment
 * collection (packages/core/src/platform/programme-records.ts), which the
 * store already hides from everyone outside compliance. These helpers add
 * the use-case checks on top: who may read, who may prepare, who may sign.
 */
import {
  getSectorPack,
  programmeRow,
  readProgrammeRows,
  type CountryListStamp,
  type GuidanceSource,
  type ProgrammeRecord,
  type Role,
  type SectorPackId,
  type StoredProgrammeRecord,
} from '@identlayer/core'
import { z } from 'zod'
import { requireOfficerHere, requireOfficerView, sourceView, type SourceView } from './_console'
import { emit, organisation, requireNamedOfficer, type Ctx, type UserActor } from './_ctx'
import { demoDisplayName } from '../personas'
import { WORDS } from './_words'

export { requireOfficerHere, requireOfficerView }

/** Everyone who may open the programme: officer, deputy, owner, or a managed officer assigned here. Agents and everyone else are refused. */
export async function requireProgrammeReader(ctx: Ctx): Promise<UserActor> {
  return requireOfficerView(ctx)
}

/** Drafting, uploading and recording: an officer or deputy (or an assigned managed officer). The owner reads and does not prepare. */
export async function requireProgrammeWriter(ctx: Ctx): Promise<UserActor> {
  return requireOfficerHere(ctx)
}

/** Signing off and approving: the named officer only (ground rule 1). */
export async function requireProgrammeSigner(ctx: Ctx): Promise<UserActor> {
  await requireOfficerHere(ctx)
  return requireNamedOfficer(ctx)
}

/** Whether the person may prepare and whether they may sign, for showing the right forms. Never throws. */
export async function programmeAbilities(ctx: Ctx): Promise<{ canPrepare: boolean; canSign: boolean }> {
  const attempt = async (check: () => Promise<unknown>, blockedCounts: boolean) => {
    try {
      await check()
      return true
    } catch (error) {
      /* The right person whose organisation's officer approval is not on record yet: show the form, and the refusal says why. */
      return blockedCounts && error instanceof Error && 'code' in error && (error as { code: string }).code === 'blocked'
    }
  }
  return { canPrepare: await attempt(() => requireProgrammeWriter(ctx), false), canSign: await attempt(() => requireProgrammeSigner(ctx), true) }
}

export async function readProgramme(ctx: Ctx): Promise<StoredProgrammeRecord[]> {
  return readProgrammeRows(await ctx.store.riskAssessments.list(ctx.orgId, { subjectType: 'programme' }))
}

async function packVersion(ctx: Ctx): Promise<string> {
  const org = await organisation(ctx)
  const id = org.sectorPackIds[0]
  return (id === undefined ? undefined : getSectorPack(id as SectorPackId))?.version ?? 'none'
}

/**
 * Append one programme record and its event. Events are officer-only: a
 * business risk rating is officer material, and a policy or training entry
 * is nobody else's business either.
 */
export async function appendProgramme(ctx: Ctx, record: ProgrammeRecord, event: { kind: string; summary: string; subjectId: string }, extra: { countryList?: CountryListStamp | null } = {}): Promise<string> {
  /* `countryList`: on a business risk sign-off, the high-risk country list the officer was shown (ratings pass; risk_assessments.country_list). */
  const row = { ...programmeRow(record, await packVersion(ctx)), ...(extra.countryList !== undefined ? { countryList: extra.countryList } : {}) }
  /* The record and its event are one write. */
  return ctx.system.atomically(async () => {
    const appended = await ctx.store.riskAssessments.append(ctx.orgId, row)
    /* The event is about the record itself: an event's subject is a row id (a uuid on Postgres), and `business` or `policy:<topic>` is not one. The programme subject travels in the payload. */
    await emit(ctx, { subjectType: 'programme', subjectId: appended.id, kind: event.kind, summary: event.summary, payload: { recordId: appended.id, subject: event.subjectId, record }, officerOnly: true })
    return appended.id
  })
}

export function sourceViews(sources: readonly GuidanceSource[]): SourceView[] {
  return sources.map(sourceView)
}

/** A calendar day, `YYYY-MM-DD`, that is a real date. */
export const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, WORDS.shared.date)
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value, WORDS.shared.realDate)

/** Senior management's approval as the officer records it (DG-158, FL-055). All three parts, or none. */
export const seniorManagementInput = z
  .object({ name: z.string().trim().max(120), role: z.string().trim().max(120), approvedOn: z.string().trim() })
  .optional()
  .transform((value, issue) => {
    if (value === undefined || (value.name === '' && value.role === '' && value.approvedOn === '')) return null
    if (value.name === '' || value.role === '' || !isoDay.safeParse(value.approvedOn).success) {
      issue.addIssue({ code: 'custom', message: WORDS.shared.seniorManagement })
      return z.NEVER
    }
    return value
  })

export interface MemberView {
  userId: string
  name: string | null
  role: Role
}

/** The organisation's members, for owners of policies and the training team view. Names come from the demo people in local mode. */
export async function membersHere(ctx: Ctx): Promise<MemberView[]> {
  const order: readonly Role[] = ['owner', 'officer', 'deputy_officer', 'admin', 'agent', 'viewer']
  const rows = await ctx.store.memberships.list(ctx.orgId)
  return [...rows]
    .sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.createdAt.localeCompare(b.createdAt))
    .map((row) => ({ userId: row.userId, name: demoDisplayName(row.userId), role: row.role }))
}

export function nameOf(userId: string): string | null {
  return demoDisplayName(userId)
}
