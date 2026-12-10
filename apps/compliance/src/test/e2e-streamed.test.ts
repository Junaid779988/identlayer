/**
 * Every e2e navigation waits for the page to finish streaming before it reads
 * the page (`streamed(page)` from `e2e/helpers.ts`; see "Streamed pages in
 * e2e" in docs/APP_GUIDE.md). Without it, a strict locator can find a second,
 * hidden copy of a streamed part on a loaded machine. This finds each
 * `goto(` and `reload(` statement and fails when the next statement does not
 * call `streamed(`.
 *
 * Exempt: a statement that only reads the response status (nothing on the
 * page is read), and an entry `go: async (page) => page.goto(...)` in a table
 * of screenshots, which the code that runs it follows with `streamed`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const e2e = path.resolve(import.meta.dirname, '..', '..', 'e2e')
const specs = fs.readdirSync(e2e).filter((name) => name.endsWith('.ts'))

/** The line index where the statement starting at `start` closes its brackets. */
function statementEnd(lines: string[], start: number): number {
  let depth = 0
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    depth += (line.match(/\(/g) ?? []).length - (line.match(/\)/g) ?? []).length
    if (depth <= 0) return index
  }
  return start
}

function unwaited(name: string): string[] {
  const lines = fs.readFileSync(path.join(e2e, name), 'utf8').split('\n')
  const found: string[] = []
  lines.forEach((line, index) => {
    if (!/\.(goto|reload)\(/.test(line)) return
    if (/^\s*expect\(\(await \w+\.goto\(.*\)\)\?\.status\(\)\)\.toBe\(\d+\)\s*$/.test(line)) return
    if (/^\s*\{.*\bgo: async \(page\) => page\.goto\(/.test(line)) return
    const end = statementEnd(lines, index)
    const next = lines.slice(end + 1).find((candidate) => candidate.trim() !== '') ?? ''
    if (!lines[end]?.includes('streamed(') && !next.includes('streamed(')) found.push(`${name}:${String(index + 1)} ${line.trim()}`)
  })
  return found
}

describe('e2e navigations wait for streaming', () => {
  it('every goto and reload is followed by streamed(page)', () => {
    expect(specs.flatMap(unwaited)).toEqual([])
  })
})
