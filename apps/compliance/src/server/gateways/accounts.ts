/**
 * Accounts: the people who sign in. A seam like the others.
 *
 * Local mode: accounts made on the sign-up page (and officers named during
 * onboarding) are kept in `accounts.json` in the data directory. There is no
 * password: signing in picks the account, which is acceptable only because
 * local mode holds made-up data on one computer. The demo personas are not
 * accounts and are never listed here.
 *
 * Supabase mode: Supabase Auth owns accounts and profiles
 * (../auth/accounts.ts). Without the service role key (or the fake sign-in
 * provider in tests) every call throws NotConfiguredError, so naming a new
 * person fails closed.
 */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { AccountExistsError, NotConfiguredError, type AccountRecord, type AccountsGateway, type NewAccount } from './types'

/** The id a new local account gets. `user-local-` keeps it apart from the seeded `user-demo-` people. */
export function newLocalUserId(): string {
  return `user-local-${randomUUID()}`
}

function store(read: () => AccountRecord[], write: (rows: AccountRecord[]) => void, now: () => Date): AccountsGateway {
  return {
    mode: 'local',
    async create(input: NewAccount) {
      const rows = read()
      const email = input.email.trim().toLowerCase()
      if (rows.some((row) => row.email === email)) throw new AccountExistsError()
      const record: AccountRecord = { userId: newLocalUserId(), orgId: input.orgId, displayName: input.displayName.trim(), email, createdAt: now().toISOString() }
      write([...rows, record])
      return record
    },
    async resetSecondFactor() {
      throw new NotConfiguredError('A second factor (local accounts have none)')
    },
    async get(userId) {
      return read().find((row) => row.userId === userId) ?? null
    },
    async findByEmail(email) {
      const wanted = email.trim().toLowerCase()
      return read().find((row) => row.email === wanted) ?? null
    },
    async list() {
      return [...read()]
    },
    async remove(userId) {
      write(read().filter((row) => row.userId !== userId))
    },
  }
}

export function createFileAccounts(file: string, now: () => Date = () => new Date()): AccountsGateway {
  const read = (): AccountRecord[] => {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown
      return Array.isArray(parsed) ? (parsed as AccountRecord[]) : []
    } catch {
      return []
    }
  }
  const write = (rows: AccountRecord[]): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(rows, null, 2), 'utf8')
  }
  return store(read, write, now)
}

export function createMemoryAccounts(now: () => Date = () => new Date()): AccountsGateway {
  let rows: AccountRecord[] = []
  return store(
    () => rows,
    (next) => {
      rows = next
    },
    now,
  )
}

/** Supabase mode without the settings the admin API needs: every call refuses. */
export function createSupabaseAccounts(): AccountsGateway {
  const refuse = async (): Promise<never> => {
    throw new NotConfiguredError('Sign-up (Supabase Auth)')
  }
  return { mode: 'not_configured', create: refuse, get: refuse, findByEmail: refuse, list: refuse, remove: refuse, resetSecondFactor: refuse }
}
