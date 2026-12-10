/**
 * Brief 6.7: the Stepper is "for the buyer flow and the new-deal wizard only,
 * since both really are sequences". This fails when another page or
 * component renders it. The style guide (/design and design-demo) shows the
 * component's states and is left out. Parity pass, 10 December 2026: setup
 * (onboarding) shows a checklist of status pills instead.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const src = path.resolve(import.meta.dirname, '..')

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return files(full)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : []
  })
}
const rel = (file: string): string => path.relative(src, file).split(path.sep).join('/')

/** The buyer flow and the new-deal wizard (used on the workspace and the desk). */
const ALLOWED = ['components/link/LinkFlow.tsx', 'components/workspace/NewDealForm.tsx']

describe('the Stepper', () => {
  it('is rendered by the buyer flow and the new-deal wizard only (brief 6.7)', () => {
    const users = [...files(path.join(src, 'app')), ...files(path.join(src, 'components'))]
      .filter((file) => !rel(file).startsWith('app/design/'))
      .filter((file) => /<Stepper\b/.test(fs.readFileSync(file, 'utf8')))
      .map(rel)
      .sort()
    expect(users).toEqual(ALLOWED)
  })
})
