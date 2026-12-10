/**
 * `docs/screens/README.md` names every screenshot folder and the milestone it
 * evidences (screenshots are filed by surface, not by milestone as brief 6.12
 * asks; `docs/ARCHITECTURE.md`, "Screenshots", open question 217). This fails
 * when a folder is added without a row, or a row names a folder that is gone.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const screens = path.resolve(import.meta.dirname, '..', '..', '..', '..', 'docs', 'screens')

describe('the screenshot index', () => {
  it('has one row per folder in docs/screens', () => {
    const folders = fs.readdirSync(screens, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
    const index = fs.readFileSync(path.join(screens, 'README.md'), 'utf8')
    const rows = [...index.matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1] ?? '').sort()
    expect(rows).toEqual(folders)
  })
})
