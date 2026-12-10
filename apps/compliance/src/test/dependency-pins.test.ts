/**
 * No package.json in the workspace may ask for "latest". A "latest" range
 * resolves to whatever was newest on the day of a fresh lockfile, so two
 * installs a week apart can build different apps from the same commit; the
 * lockfile then records "specifier: latest" and hides the version that was
 * actually chosen. Each dependency names an exact version or a range instead
 * (the @radix-ui entries and cmdk in packages/ui, and @hookform/resolvers here,
 * were pinned to the versions pnpm-lock.yaml already resolved, docs pass).
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(import.meta.dirname, '..', '..', '..', '..')
const SKIP = new Set(['node_modules', '.git', '.next', '.data', '.turbo', 'dist', 'coverage'])
const FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const

function packageFiles(dir: string, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP.has(entry.name) || entry.name.startsWith('.next')) continue
      packageFiles(path.join(dir, entry.name), found)
    } else if (entry.name === 'package.json') {
      found.push(path.join(dir, entry.name))
    }
  }
  return found
}

/**
 * True for a range that floats to whatever is newest on install day: "latest"
 * or another dist-tag ("next", "canary", "beta", "rc", "alpha",
 * "experimental"), as itself or at the end of an alias ("npm:pkg@latest"), and
 * the any-version ranges "*", "x" and "" (review of the docs pass: those
 * resolve exactly like "latest").
 */
const FLOATING_TAGS = ['latest', 'next', 'canary', 'beta', 'rc', 'alpha', 'experimental']
function asksForLatest(range: string): boolean {
  const value = range.trim().toLowerCase()
  if (value === '' || value === '*' || value === 'x') return true
  const tag = value.includes('@') ? value.slice(value.lastIndexOf('@') + 1) : value
  return FLOATING_TAGS.includes(tag)
}

/**
 * Every floating range in one package.json: the four dependency fields, and
 * the places that override them (`overrides`, `resolutions`, `pnpm.overrides`),
 * which would otherwise bring "latest" back through the side door.
 */
function floatingEntries(json: Record<string, unknown>): string[] {
  const found: string[] = []
  const scan = (where: string, value: unknown) => {
    if (typeof value === 'string') {
      if (asksForLatest(value)) found.push(where)
    } else if (value !== null && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) scan(`${where} ${key}`, inner)
    }
  }
  for (const field of FIELDS) {
    for (const [name, range] of Object.entries((json[field] as Record<string, string> | undefined) ?? {})) {
      if (typeof range === 'string' && asksForLatest(range)) found.push(`${field} ${name}`)
    }
  }
  scan('overrides', json.overrides)
  scan('resolutions', json.resolutions)
  scan('pnpm.overrides', (json.pnpm as Record<string, unknown> | undefined)?.overrides)
  return found
}

describe('dependency pins', () => {
  const files = packageFiles(root)

  it('finds the workspace package.json files', () => {
    const names = files.map((file) => path.relative(root, file)).sort()
    expect(names).toEqual(expect.arrayContaining(['package.json', 'apps/compliance/package.json', 'packages/ui/package.json', 'packages/core/package.json']))
  })

  it('has no dependency on "latest" in any package.json', () => {
    const latest: string[] = []
    for (const file of files) {
      const json = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
      for (const entry of floatingEntries(json)) latest.push(`${path.relative(root, file)} ${entry}`)
    }
    expect(latest).toEqual([])
  })

  it('catches every floating range and override, not only a plain "latest"', () => {
    const json = {
      dependencies: { a: 'latest', b: '^1.2.3', c: 'npm:c@latest', d: '*', e: 'next', f: 'workspace:*' },
      devDependencies: { g: '', h: '1.0.0' },
      overrides: { i: 'latest', nested: { j: 'canary' } },
      resolutions: { k: 'x' },
      pnpm: { overrides: { l: 'LATEST', m: '2.0.0' } },
    }
    expect(floatingEntries(json).sort()).toEqual(
      [
        'dependencies a',
        'dependencies c',
        'dependencies d',
        'dependencies e',
        'devDependencies g',
        'overrides i',
        'overrides nested j',
        'resolutions k',
        'pnpm.overrides l',
      ].sort(),
    )
  })

  it('has no "latest" in pnpm-workspace.yaml overrides or catalogs', () => {
    const file = path.join(root, 'pnpm-workspace.yaml')
    const yaml = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
    const floating = yaml.split('\n').filter((line) => /:\s*['"]?(latest|next|canary|\*)['"]?\s*$/i.test(line))
    expect(floating).toEqual([])
  })

  it('has no "latest" specifier in pnpm-lock.yaml', () => {
    const lock = fs.readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8')
    expect(lock.split('\n').filter((line) => /^\s*specifier:\s*['"]?(latest|next|canary|\*)['"]?\s*$/i.test(line))).toEqual([])
  })
})
