/**
 * Each Playwright project runs one surface's spec against the server and seed
 * that spec was written for (see the top of each file in `e2e`). A project
 * whose `testMatch` also matches another spec runs that spec against the
 * wrong server: `screens` once took `sumsub-screens.spec.ts`, and `desk` took
 * `hardening-desk.spec.ts`. This fails when a project matches any spec file
 * other than its own, except the smoke project, which runs the review spec
 * on purpose.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import config from '../../playwright.config'

const e2e = path.resolve(import.meta.dirname, '..', '..', 'e2e')
const specs = fs.readdirSync(e2e).filter((name) => name.endsWith('.spec.ts'))

/* Projects that run more than their own file, on purpose. */
const SHARED: Record<string, string[]> = { smoke: ['smoke.spec.ts', 'review.spec.ts'] }

describe('Playwright projects', () => {
  it('each project matches its own spec file and no other', () => {
    const wrong: string[] = []
    for (const project of config.projects ?? []) {
      const name = project.name ?? ''
      const match = project.testMatch
      if (!(match instanceof RegExp)) {
        wrong.push(`${name}: testMatch is not a single pattern`)
        continue
      }
      const matched = specs.filter((spec) => match.test(path.join(e2e, spec))).sort()
      const expected = (SHARED[name] ?? [`${name}.spec.ts`]).sort()
      if (JSON.stringify(matched) !== JSON.stringify(expected)) wrong.push(`${name}: ${matched.join(', ') || 'nothing'}`)
    }
    expect(wrong).toEqual([])
  })
})
