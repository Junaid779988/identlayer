/**
 * Holds the old values e2e/measured-spacing.spec.ts puts back on the drawn
 * page (timing pass, 11 December 2026) to git: each `before` is in the file
 * before the screens pass's commit and not after it, and each `now` is in the
 * file today. Without git history (a shallow or exported copy) the git half
 * is skipped, saying so; the half on today's files always runs.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SCREENS_PASS_COMMIT, SCREENS_PASS_OLD_PADDING } from './screens-pass-old-values'

const ROOT = path.resolve(import.meta.dirname, '../../../..')

function gitShow(revision: string, file: string): string | null {
  try {
    return execFileSync('git', ['show', `${revision}:${file}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return null
  }
}

const hasHistory = gitShow(`${SCREENS_PASS_COMMIT}^`, 'package.json') !== null

describe('the screens pass padding fixes, old and new', () => {
  for (const [name, entry] of Object.entries(SCREENS_PASS_OLD_PADDING)) {
    it(`${name}: today's file holds the new value and not the old`, () => {
      const today = fs.readFileSync(path.join(ROOT, entry.file), 'utf8')
      expect(today).toContain(entry.now)
      expect(today).not.toContain(entry.before)
    })
    it.skipIf(!hasHistory)(`${name}: the old value is the one in git before ${SCREENS_PASS_COMMIT}, and the commit took it out`, () => {
      expect(gitShow(`${SCREENS_PASS_COMMIT}^`, entry.file)).toContain(entry.before)
      const after = gitShow(SCREENS_PASS_COMMIT, entry.file)
      expect(after).not.toContain(entry.before)
      expect(after).toContain(entry.now)
    })
  }
})
