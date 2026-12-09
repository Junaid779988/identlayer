import { notPermitted, requireUser, type Ctx } from './_ctx'

/**
 * The organisations on the platform, for a platform admin: names, types,
 * plans and member counts. Nothing officer-only is in it. Reading more needs
 * the emergency access flow, which is not built yet.
 */
export async function organisationsForPlatform(ctx: Ctx) {
  const user = requireUser(ctx)
  if (user.orgType !== 'platform' || (user.role !== 'owner' && user.role !== 'admin')) throw notPermitted()
  return ctx.system.organisationsOverview()
}
