#!/usr/bin/env node
// Checks every quote in docs/regulatory/requirements.json against the
// extracted text of its source.
//
//   node scripts/regulatory/verify-quotes.mjs <sources-dir> [--json]
//
// A quote passes when it appears word for word in the text of the file the
// row names, after both are put through normalise() in lib.mjs: quote
// characters straightened, direction marks dropped, whitespace collapsed.
// Nothing else is forgiven. The quote must also sit on the page the row
// cites, or start on it and run on to the next page.
//
// Exits 1 on any miss, on a missing source text, or on a row with no quote.

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { REQUIREMENTS_PATH, normalise, readJson, splitPages, withoutMarkers } from './lib.mjs'

function loadSource(dir, file, cache) {
  if (cache.has(file)) return cache.get(file)
  const path = resolve(dir, file)
  let loaded = null
  if (existsSync(path)) {
    const text = readFileSync(path, 'utf8')
    const pages = new Map()
    const rawPages = splitPages(text)
    for (const [number, body] of rawPages) pages.set(number, normalise(body))
    loaded = { whole: normalise(withoutMarkers(text)), pages, rawPages }
  }
  cache.set(file, loaded)
  return loaded
}

export function verify(rows, dir) {
  const cache = new Map()
  const misses = []
  const perFile = new Map()
  for (const row of rows) {
    const tally = perFile.get(row.file) ?? { rows: 0, misses: 0 }
    tally.rows += 1
    perFile.set(row.file, tally)
    const fail = (reason) => {
      tally.misses += 1
      misses.push({ id: row.id, file: row.file, page: row.page, reason, quote: row.quote })
    }
    if (typeof row.quote !== 'string' || row.quote.trim() === '') {
      fail('the row has no quote')
      continue
    }
    if (!row.file) {
      fail('the row names no source file')
      continue
    }
    const source = loadSource(dir, row.file, cache)
    if (!source) {
      fail(`source text ${row.file} is not in the directory`)
      continue
    }
    const quote = normalise(row.quote)
    if (!source.whole.includes(quote)) {
      fail('quote not found in the source text')
      continue
    }
    if (source.pages.size === 0) continue
    const page = source.pages.get(row.page)
    if (page === undefined) {
      fail(`the source has no page ${row.page}`)
      continue
    }
    if (page.includes(quote)) continue
    // A quote may start on the cited page and end on the next one.
    const next = source.rawPages.get(row.page + 1)
    const joined = next === undefined ? null : normalise(`${source.rawPages.get(row.page)} ${next}`)
    if (joined !== null && joined.includes(quote) && !normalise(next).includes(quote)) continue
    const found = [...source.pages].filter(([, body]) => body.includes(quote)).map(([number]) => number)
    fail(`quote is not on page ${row.page}${found.length ? `; it is on page ${found.join(', ')}` : ''}`)
  }
  return { misses, perFile }
}

function main() {
  const args = process.argv.slice(2)
  const dir = args.find((arg) => !arg.startsWith('--'))
  if (!dir) {
    console.error('Usage: node scripts/regulatory/verify-quotes.mjs <sources-dir> [--json]')
    process.exit(2)
  }
  const rows = readJson(REQUIREMENTS_PATH)
  const { misses, perFile } = verify(rows, resolve(dir))
  if (args.includes('--json')) {
    console.log(JSON.stringify({ rows: rows.length, misses }, null, 1))
  } else {
    for (const miss of misses) console.error(`${miss.id} (${miss.file}, p. ${miss.page}): ${miss.reason}\n    "${miss.quote}"`)
    for (const [file, tally] of [...perFile].sort()) console.log(`${String(tally.rows - tally.misses).padStart(4)} of ${String(tally.rows).padStart(4)}  ${file}`)
    console.log(`${rows.length - misses.length} of ${rows.length} quotes match their source word for word. ${misses.length} ${misses.length === 1 ? 'miss' : 'misses'}.`)
  }
  process.exit(misses.length ? 1 : 0)
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) main()
