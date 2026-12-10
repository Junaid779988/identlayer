/**
 * Design rules for the console pass's screens, as tests (console review,
 * 10 December 2026). CLAUDE.md: "Use only theme utilities". tokens.css: ink-3
 * is for "hints, placeholders, disabled: exempt from AA as inactive text"; it
 * measures about 3.1 to 1 on canvas, so text that carries a fact ("None",
 * "Not on record") must not use it. Icons marked aria-hidden may.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const src = path.resolve(import.meta.dirname, '..', '..')

function files(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return files(full)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : []
  })
}
const rel = (file: string): string => path.relative(src, file).split(path.sep).join('/')

const consoleFiles = [...files(path.join(src, 'components', 'console')), ...files(path.join(src, 'app', 'console')), ...files(path.join(src, 'app', 'desk'))]
const chartFiles = [path.join(src, 'components', 'account', 'UsageChart.tsx')]

describe('console pass design rules', () => {
  it('finds the files', () => {
    expect(consoleFiles.some((file) => rel(file) === 'components/console/screens/ReportScreen.tsx')).toBe(true)
    expect(fs.existsSync(chartFiles[0]!)).toBe(true)
  })

  it('never sets console text in ink-3, which fails AA; only hidden icons may use it', () => {
    const problems: string[] = []
    for (const file of consoleFiles) {
      fs.readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          if (/\btext-ink-3\b/.test(line) && !/aria-hidden/.test(line) && !/group-disabled:text-ink-3|placeholder:text-ink-3/.test(line)) problems.push(`${rel(file)}:${String(index + 1)}`)
        })
    }
    expect(problems).toEqual([])
  })

  it('takes radii from the theme, never an arbitrary value', () => {
    const problems = [...consoleFiles, ...chartFiles].filter((file) => /\brounded-\[/.test(fs.readFileSync(file, 'utf8'))).map(rel)
    expect(problems).toEqual([])
  })
})
