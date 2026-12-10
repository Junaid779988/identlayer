/**
 * The database's copy of each pack's retention rule (app.retention_rule in
 * supabase/migrations/20261210210000_retention_and_jobs.sql) is the rule in
 * packages/core, pack by pack: the same years and the same events.
 */
import { builtSectorPacks } from '@identlayer/core'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { jobSecret } from './http'

const migration = fs.readFileSync(path.resolve(import.meta.dirname, '../../../../../supabase/migrations/20261210210000_retention_and_jobs.sql'), 'utf8')

describe('app.retention_rule', () => {
  it('lists every built pack with its years and events', () => {
    const rows = [...migration.matchAll(/\('(ae\.[a-z_]+)', (\d+), array\[([^\]]+)\]\)/g)].map((match) => ({
      pack: match[1]!,
      years: Number(match[2]),
      kinds: match[3]!.split(',').map((kind) => kind.trim().replace(/'/g, '')),
    }))
    const packs = builtSectorPacks()
    expect(rows.map((row) => row.pack).sort()).toEqual(packs.map((pack) => pack.id).sort())
    for (const pack of packs) {
      const row = rows.find((item) => item.pack === pack.id)!
      expect(row.years, pack.id).toBe(pack.retention!.years)
      expect(row.kinds, pack.id).toEqual(pack.retention!.events.map((event) => event.kind))
    }
  })

  it('the enum knows every event kind the packs use', () => {
    const base = fs.readFileSync(path.resolve(import.meta.dirname, '../../../../../supabase/migrations/20261208100000_schema.sql'), 'utf8')
    const enumBody = /create type public\.retention_event_kind as enum \(([^;]+)\);/.exec(base)![1]!
    const known = new Set([...enumBody.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]))
    for (const match of migration.matchAll(/retention_event_kind add value if not exists '([a-z_]+)'/g)) known.add(match[1])
    for (const pack of builtSectorPacks()) for (const event of pack.retention!.events) expect(known.has(event.kind), event.kind).toBe(true)
  })
})

describe('the job secret', () => {
  it('is IDENTLAYER_JOBS_SECRET, or CRON_SECRET when that is unset', () => {
    expect(jobSecret({ IDENTLAYER_JOBS_SECRET: 'a'.repeat(20), CRON_SECRET: 'b'.repeat(20) } as unknown as NodeJS.ProcessEnv)).toBe('a'.repeat(20))
    expect(jobSecret({ CRON_SECRET: 'b'.repeat(20) } as unknown as NodeJS.ProcessEnv)).toBe('b'.repeat(20))
    expect(jobSecret({} as NodeJS.ProcessEnv)).toBeUndefined()
  })
})
