/**
 * Every open question in `docs/OPEN_QUESTIONS.md` is the owner's to answer, so
 * every one must be named in the "Waiting on the owner" section of
 * `docs/STATUS.md`, the page the owner reads (docs pass, 10 December 2026).
 * Before this test, 188 to 203 and the risk pass's 208 to 210 were in the
 * questions file and nowhere in STATUS, among some seventy older ones.
 *
 * STATUS cites a question by its number in brackets, as its own header says
 * ("Numbers in brackets are questions in docs/OPEN_QUESTIONS.md"): "(185)",
 * "(54, 153)", "(106 to 110)". Only numbers inside round brackets in that
 * section count; a number in backticks or with a decimal point ("brief 7.5")
 * is not a question.
 *
 * A question that is resolved or retired is left out on purpose, by name, in
 * RESOLVED_OR_RETIRED below. The test checks that each entry there is marked
 * resolved or retired in the questions file, so the list cannot hide an open
 * question, and that every row marked so is in the list, so it stays explicit.
 * Numbers retired or skipped with no row must never come back as a new row.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const docs = path.resolve(import.meta.dirname, '..', '..', '..', '..', 'docs')
const read = (name: string): string => fs.readFileSync(path.join(docs, name), 'utf8')

/** Rows of OPEN_QUESTIONS.md that are answered and need no line in STATUS. */
const RESOLVED_OR_RETIRED: Readonly<Record<number, string>> = {
  1: 'Resolved on 8 December 2026: the platform is built new here.',
  2: 'Resolved on 8 December 2026: MoE Circular 05/2022 read.',
  5: 'Resolved on 8 December 2026: the five business days traced to two sources.',
  17: 'Resolved on 8 December 2026: the 2025 law and its regulations read.',
  25: 'Retired on 10 December 2026, under English only.',
  75: 'Resolved on 10 December 2026 (storage pass).',
  78: 'Resolved on 10 December 2026 (hardening pass).',
  162: 'Resolved by the team polish pass: every page of open sessions is read.',
}

/** Numbers with no row: retired (116 to 118, 120 to 123) or skipped (196 to 198, 204 to 207). Never reused. */
const NEVER_REUSED: readonly number[] = [116, 117, 118, 120, 121, 122, 123, 196, 197, 198, 204, 205, 206, 207]

type QuestionRow = { number: number; text: string }

/** Every numbered table row: `| 185 | **What do ...** ... |`. */
function questionRows(markdown: string): QuestionRow[] {
  const rows: QuestionRow[] = []
  for (const line of markdown.split('\n')) {
    const match = /^\|\s*(\d+)\s*\|(.*)$/.exec(line)
    if (match?.[1] !== undefined && match[2] !== undefined) rows.push({ number: Number(match[1]), text: match[2] })
  }
  return rows
}

/** True when the row says it is answered: "Resolved on ...", "Resolved by ...", "Retired on ...". */
function markedClosed(text: string): boolean {
  // The question cell is the first cell after the number; it must open with the mark, so a later column cannot close it.
  const questionCell = text.split('|')[0] ?? ''
  return /^\s*\*\*(Resolved|Retired)\b/.test(questionCell)
}

/** The body of one `## ` section, up to the next `## ` heading. */
function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`\n## ${heading}\n`)
  if (start < 0) throw new Error(`No section "## ${heading}"`)
  const body = markdown.slice(start + heading.length + 5)
  const end = body.indexOf('\n## ')
  return end < 0 ? body : body.slice(0, end)
}

/**
 * Question numbers cited in round brackets: "(185)", "(54, 153)", "(106 to 110)", "(`X`, 152)", "(217; see ...)".
 * A number counts only where a citation can stand: at the start of the brackets or after a comma, a semicolon,
 * "and", "or", "see" or "question", and followed by the end, a comma, a semicolon, "and" or "or". So a date
 * ("10 December 2026"), a section ("brief section 18"), an article or a count ("5 to 10 days", "24 hours") is
 * not taken for a question (review of the docs pass). A citation written another way is not counted, and the
 * test then fails, which is the safe side.
 */
const BEFORE = String.raw`(?<=^\s*|[,;]\s*|\b(?:and|or|see|questions?)\s+)`
const AFTER = String.raw`(?=\s*(?:$|[,;]|(?:and|or)\b))`
function citedNumbers(text: string): Set<number> {
  const cited = new Set<number>()
  for (const group of text.matchAll(/\(([^()]*)\)/g)) {
    let inside = (group[1] ?? '').replace(/`[^`]*`/g, ' ').replace(/"[^"]*"/g, ' ')
    inside = inside.replace(new RegExp(`${BEFORE}(\\d{1,3})\\s+to\\s+(\\d{1,3})${AFTER}`, 'g'), (_whole, from: string, to: string) => {
      for (let n = Number(from); n <= Number(to); n++) cited.add(n)
      return ' '
    })
    for (const number of inside.matchAll(new RegExp(`${BEFORE}(\\d{1,3})${AFTER}`, 'g'))) cited.add(Number(number[1]))
  }
  return cited
}

const questions = questionRows(read('OPEN_QUESTIONS.md'))
const owner = section(read('STATUS.md'), 'Waiting on the owner')

describe('every open question is waiting on the owner in STATUS', () => {
  it('reads the question rows', () => {
    expect(questions.length).toBeGreaterThan(190)
    const numbers = questions.map((row) => row.number)
    expect(new Set(numbers).size, 'a question number is used twice').toBe(numbers.length)
  })

  it('lists every open question in "Waiting on the owner"', () => {
    const cited = citedNumbers(owner)
    const missing = questions.filter((row) => !(row.number in RESOLVED_OR_RETIRED) && !cited.has(row.number)).map((row) => row.number)
    expect(missing, 'open questions missing from STATUS.md "Waiting on the owner"; cite each in brackets there, or mark it resolved').toEqual([])
  })

  it('cites no number that is not an open question', () => {
    const known = new Set(questions.map((row) => row.number))
    const stray = [...citedNumbers(owner)].filter((n) => !known.has(n) || n in RESOLVED_OR_RETIRED).sort((a, b) => a - b)
    expect(stray, 'STATUS.md "Waiting on the owner" cites a number with no open question').toEqual([])
  })

  it('leaves out only questions the file marks resolved or retired', () => {
    for (const [number, why] of Object.entries(RESOLVED_OR_RETIRED)) {
      const row = questions.find((candidate) => candidate.number === Number(number))
      expect(row, `question ${number} (${why}) is not in OPEN_QUESTIONS.md`).toBeDefined()
      expect(markedClosed(row?.text ?? ''), `question ${number} is excluded but not marked resolved or retired`).toBe(true)
    }
    const unlisted = questions.filter((row) => markedClosed(row.text) && !(row.number in RESOLVED_OR_RETIRED)).map((row) => row.number)
    expect(unlisted, 'marked resolved or retired: add to RESOLVED_OR_RETIRED with the reason').toEqual([])
  })

  it('never reuses a retired or skipped number', () => {
    const reused = questions.filter((row) => NEVER_REUSED.includes(row.number)).map((row) => row.number)
    expect(reused).toEqual([])
  })
})

describe('the parsing behind it', () => {
  it('reads numbers, lists and ranges in brackets only', () => {
    const text = 'Keys (19, 20). Emergency (106 to 108). Stripe (`STRIPE_MODE`, `live` or `test`, 152). Brief 7.5 and 6.12 (brief 7.5). Plain 44 outside. (`docs/ARCHITECTURE.md`, "Libraries"). (M2 entry)'
    expect([...citedNumbers(text)].sort((a, b) => a - b)).toEqual([19, 20, 106, 107, 108, 152])
  })

  it('does not take a date, a section, an article or a count in brackets for a question (review of the docs pass)', () => {
    // Each of these would have let an uncited question pass: "(10 December 2026)" cited 10, "(brief section 18)" cited 18.
    const text = 'Added (10 December 2026). See (brief section 18). Per (Article 15 of the law). Within (5 to 10 days). Pages (pages 3 to 7). Under (24 hours).'
    expect([...citedNumbers(text)]).toEqual([])
  })

  it('still reads the citation forms STATUS uses', () => {
    const text = '(54, answered for now by the team pass) (211, surfaces pass) (217; see "Screenshots" below) (3, 4 and 9) (7 or 63) (see 35) (question 64)'
    expect([...citedNumbers(text)].sort((a, b) => a - b)).toEqual([3, 4, 7, 9, 35, 54, 63, 64, 211, 217])
  })

  it('takes a row as closed only when its question cell opens with Resolved or Retired (review of the docs pass)', () => {
    // An open row whose later column says "**Resolved**" was treated as closed, so the exclusion list could hide it.
    const [open] = questionRows('| 9 | **What is the goAML schema?** Open. | It matters. | **Resolved** per deal in the meantime. |')
    expect(markedClosed(open?.text ?? '')).toBe(false)
    const [closed] = questionRows('| 2 | **Resolved on 8 December 2026.** Read. | x | Closed. |')
    expect(markedClosed(closed?.text ?? '')).toBe(true)
  })

  it('fails when an open question is not cited', () => {
    const file = '| 1 | **Resolved on 8 December 2026.** Done. | x | y |\n| 2 | **Open?** | x | y |\n| 3 | **Open too?** | x | y |'
    const rows = questionRows(file)
    const cited = citedNumbers('- Something (2).')
    const missing = rows.filter((row) => !markedClosed(row.text) && !cited.has(row.number)).map((row) => row.number)
    expect(missing).toEqual([3])
  })

  it('finds the section up to the next heading', () => {
    expect(section('# T\n\n## Waiting on the owner\n\n- A (1).\n\n## Next\n- B (2).', 'Waiting on the owner')).toBe('\n- A (1).\n')
  })
})
