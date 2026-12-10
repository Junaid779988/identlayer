/**
 * Developers that signed themselves up (/admin/developers, open question
 * 144). Anyone can sign up as a developer under any name, a real developer's
 * included, and a buyer file holds the buyer's identity, so such a developer
 * is neither offered nor accepted for a share until the platform team
 * confirms it. Developers the platform team creates from /admin need no
 * confirmation. The database refuses a share to an unconfirmed one too
 * (20261210254300_developer_confirmation.sql).
 *
 * What the platform team checks before confirming, and against what, is for
 * the owner (question 144). The page asks for a written reason, kept as a
 * hash on both chains, as for desk assignments.
 */
import { z } from 'zod'
import { demoDisplayName } from '../personas'
import { notFound, parse, UseCaseError, type Ctx } from './_ctx'
import { requirePlatformStaff } from './platformAdmin'

export interface DeveloperConfirmationItem {
  orgId: string
  name: string
  signedUpAt: string
  members: number
  confirmed: { at: string; by: string; byName: string | null } | null
}

async function displayName(ctx: Ctx, userId: string): Promise<string | null> {
  let name = ''
  if (ctx.gateways.accounts.mode !== 'not_configured') {
    try {
      name = (await ctx.gateways.accounts.get(userId))?.displayName ?? ''
    } catch {
      name = ''
    }
  }
  return name.length > 0 ? name : demoDisplayName(userId)
}

/** Self-made developers: those waiting first (oldest first), then those confirmed. */
export async function developersForPlatform(ctx: Ctx): Promise<DeveloperConfirmationItem[]> {
  requirePlatformStaff(ctx)
  const rows = await ctx.system.developersForConfirmation()
  const items: DeveloperConfirmationItem[] = []
  for (const row of rows) {
    items.push({ ...row, confirmed: row.confirmed === null ? null : { ...row.confirmed, byName: await displayName(ctx, row.confirmed.by) } })
  }
  return items
}

export const confirmDeveloperInput = z.object({ orgId: z.string().min(1).max(120), reason: z.string().trim().min(10).max(500) }).strict()
export type ConfirmDeveloperInput = z.input<typeof confirmDeveloperInput>

/** "Confirm developer": from now on brokerages may share buyer files with it. Recorded once; a second is a conflict. */
export async function confirmDeveloper(ctx: Ctx, input: ConfirmDeveloperInput): Promise<{ orgId: string }> {
  const user = requirePlatformStaff(ctx)
  const data = parse(confirmDeveloperInput, input)
  const result = await ctx.system.confirmDeveloper({ orgId: data.orgId, staffUserId: user.userId, reason: data.reason, at: ctx.now })
  if (result === 'not_found') throw notFound()
  if (result === 'conflict') throw new UseCaseError('conflict', 'This developer is already confirmed')
  return { orgId: data.orgId }
}
