/**
 * `docs/screens/README.md` names every screenshot folder and the milestone it
 * evidences (screenshots are filed by surface, not by milestone as brief 6.12
 * asks; `docs/ARCHITECTURE.md`, "Screenshots", open question 217). This fails
 * when a folder is added without a row, or a row names a folder that is gone.
 *
 * Its "Every file" section lists each PNG under its folder's heading (screens
 * pass): a PNG not listed fails, and so does a listed file that is gone.
 * Every PNG is held under 1,500,000 bytes (cleanup pass).
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const screens = path.resolve(import.meta.dirname, '..', '..', '..', '..', 'docs', 'screens')
/** "Under 1.5 MB" in `docs/screens/README.md`, read as decimal megabytes. */
const MAX_BYTES = 1_500_000

describe('the screenshot index', () => {
  it('has one row per folder in docs/screens', () => {
    const folders = fs.readdirSync(screens, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
    const index = fs.readFileSync(path.join(screens, 'README.md'), 'utf8')
    const rows = [...index.matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1] ?? '').sort()
    expect(rows).toEqual(folders)
  })

  it('lists every PNG in docs/screens under "Every file", and every file it lists exists', () => {
    const onDisk: string[] = []
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name.endsWith('.png')) onDisk.push(path.relative(screens, full).split(path.sep).join('/'))
      }
    }
    walk(screens)
    const index = fs.readFileSync(path.join(screens, 'README.md'), 'utf8')
    const start = index.indexOf('\n## Every file\n')
    expect(start, 'README.md has an "## Every file" section').toBeGreaterThan(-1)
    const section = index.slice(start + 1).split(/\n## /)[0] ?? ''
    const listed: string[] = []
    let folder: string | null = null
    for (const line of section.split('\n')) {
      const heading = /^### `([^`]+)`$/.exec(line)
      if (heading !== null) folder = heading[1] ?? null
      for (const match of line.matchAll(/`([^`]+\.png)`/g)) {
        expect(folder, `${match[1] ?? ''} is listed before any folder heading`).not.toBeNull()
        listed.push(`${folder ?? ''}/${match[1] ?? ''}`)
      }
    }
    expect(new Set(listed).size, 'no file is listed twice').toBe(listed.length)
    expect(onDisk.filter((file) => !listed.includes(file)), 'PNGs not listed in README.md').toEqual([])
    expect(listed.filter((file) => !onDisk.includes(file)), 'README.md entries with no file').toEqual([])
    /* The two named in the task that set this up. */
    expect(listed).toContain('dpms/customer-matches-390.png')
    expect(listed).toContain('workspace/party-identity-not-confirmed-1440.png')
  })

  /*
   * Brief 6.12 and the README's own rule: every screenshot under 1.5 MB,
   * counted as 1,500,000 bytes (cleanup pass). The specs' MAX_BYTES of
   * 1.5 * 1024 * 1024 let `console/party-company-390.png` through at
   * 1,526,890 bytes; this holds every file in the folder to the smaller one.
   */
  it('holds every PNG in docs/screens under 1,500,000 bytes', () => {
    const over: string[] = []
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name.endsWith('.png')) {
          const bytes = fs.statSync(full).size
          if (bytes >= MAX_BYTES) over.push(`${path.relative(screens, full).split(path.sep).join('/')} (${bytes.toLocaleString('en')} bytes)`)
        }
      }
    }
    walk(screens)
    expect(over, 'PNGs at or over 1,500,000 bytes').toEqual([])
  })
})

