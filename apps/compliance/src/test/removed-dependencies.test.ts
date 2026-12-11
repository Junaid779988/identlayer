/**
 * Cleanup pass (11 December 2026): `jszip` (the app) and
 * `@radix-ui/react-collapsible` (packages/ui) were installed and imported
 * nowhere, so they were removed with `pnpm remove`. This fails if either comes
 * back into a package.json or the lockfile without a use. The other unused
 * packages (`@react-pdf/renderer`, `react-hook-form`, `@hookform/resolvers`)
 * stay until the owner answers questions 174 and 175 (`docs/STATUS.md`).
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(import.meta.dirname, '..', '..', '..', '..')
const REMOVED = ['jszip', '@radix-ui/react-collapsible']

describe('dependencies removed in the cleanup pass', () => {
  it('are in no package.json of the workspace', () => {
    for (const file of ['package.json', 'apps/compliance/package.json', 'packages/ui/package.json', 'packages/core/package.json', 'packages/db/package.json']) {
      const full = path.join(root, file)
      if (!fs.existsSync(full)) continue
      const manifest = JSON.parse(fs.readFileSync(full, 'utf8')) as Record<string, Record<string, string> | undefined>
      for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        for (const name of REMOVED) expect(manifest[field]?.[name], `${file} ${field} ${name}`).toBeUndefined()
      }
    }
  })

  it('are not in the lockfile', () => {
    const lock = fs.readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8')
    for (const name of REMOVED) expect(lock.includes(`${name}@`) || lock.includes(`'${name}':`) || lock.includes(`\n      ${name}:`), name).toBe(false)
  })

  it('the packages still waiting on the owner are still declared', () => {
    const app = JSON.parse(fs.readFileSync(path.join(root, 'apps/compliance/package.json'), 'utf8')) as { dependencies: Record<string, string> }
    for (const name of ['@react-pdf/renderer', 'react-hook-form', '@hookform/resolvers']) expect(app.dependencies[name], name).toBeDefined()
  })
})
