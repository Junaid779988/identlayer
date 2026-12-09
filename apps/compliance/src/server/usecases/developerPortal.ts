import type { Role } from '@identlayer/core'
import { demoDisplayName } from '../personas'
import { notPermitted, requireUser, type Ctx, type UserActor } from './_ctx'
import { sharedFilesForDeveloper } from './buyerFiles'

/**
 * The developer portal's other pages: projects, the broker network and
 * settings. Each reads only what the developer already receives: files
 * brokerages shared with them and not withdrawn, and their own organisation.
 */

function requireDeveloper(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.orgType !== 'developer') throw notPermitted()
  return user
}

export interface DeveloperProject {
  /** The community the files name, or null for files with no community recorded. */
  community: string | null
  files: number
  cleared: number
  brokerages: string[]
  latestSharedAt: string
}

/**
 * Projects, from the buyer files shared with the developer: one row per
 * community. It reads the files (to know their community), so it goes through
 * sharedFilesForDeveloper and each file read is written to the access log.
 */
export async function projectsForDeveloper(ctx: Ctx): Promise<DeveloperProject[]> {
  requireDeveloper(ctx)
  const files = await sharedFilesForDeveloper(ctx)
  const byCommunity = new Map<string, DeveloperProject>()
  for (const file of files) {
    if (file.summary === null) continue
    const key = file.summary.community ?? ''
    const row = byCommunity.get(key) ?? { community: file.summary.community, files: 0, cleared: 0, brokerages: [], latestSharedAt: file.sharedAt }
    row.files += 1
    if (file.summary.status === 'cleared') row.cleared += 1
    if (!row.brokerages.includes(file.brokerage)) row.brokerages.push(file.brokerage)
    if (file.sharedAt > row.latestSharedAt) row.latestSharedAt = file.sharedAt
    byCommunity.set(key, row)
  }
  return [...byCommunity.values()].sort((a, b) => (a.latestSharedAt < b.latestSharedAt ? 1 : -1))
}

export interface DeveloperBroker {
  orgId: string
  name: string
  /** Files shared with the developer and not withdrawn. */
  files: number
  latestSharedAt: string
}

/**
 * The broker network: the brokerages that share buyer files with the
 * developer through identlayer, from the shares alone. No file is read, so
 * nothing is logged.
 */
export async function brokersForDeveloper(ctx: Ctx): Promise<DeveloperBroker[]> {
  const user = requireDeveloper(ctx)
  const byOrg = new Map<string, DeveloperBroker>()
  for (const { share, file, fromOrg } of await ctx.system.sharesTo(user.orgId)) {
    if (file.kind !== 'buyer_file') continue
    const row = byOrg.get(fromOrg.id) ?? { orgId: fromOrg.id, name: fromOrg.name, files: 0, latestSharedAt: share.createdAt }
    row.files += 1
    if (share.createdAt > row.latestSharedAt) row.latestSharedAt = share.createdAt
    byOrg.set(fromOrg.id, row)
  }
  return [...byOrg.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export interface DeveloperSettings {
  organisation: string
  you: { name: string | null; role: Role }
  members: Array<{ name: string | null; role: Role }>
}

/** The developer's own organisation and its people. */
export async function developerSettings(ctx: Ctx): Promise<DeveloperSettings> {
  const user = requireDeveloper(ctx)
  const org = await ctx.store.organisations.get(user.orgId)
  const members = await ctx.store.memberships.list(user.orgId)
  return {
    organisation: org?.name ?? '',
    you: { name: demoDisplayName(user.userId), role: user.role },
    members: members.map((row) => ({ name: demoDisplayName(row.userId), role: row.role })).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')),
  }
}
