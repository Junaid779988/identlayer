#!/usr/bin/env node
// Fails if any requirement in the regulatory map lacks a source, file,
// instrument, section, page, quote, pack or implementing table; if a row
// names a document, instrument or pack that does not exist; if an id is
// missing from the Markdown; or if the Markdown is out of step with the JSON.
//
// It does not need the source texts. To check quotes word for word against
// them, run: node scripts/regulatory/verify-quotes.mjs <sources-dir>
import { readFileSync } from 'node:fs'
import { INSTRUMENTS, MAP_PATH, PACKS, REQUIREMENTS_PATH, SOURCES_PATH } from './regulatory/lib.mjs'
import { render } from './regulatory/render-map.mjs'

const rows = JSON.parse(readFileSync(REQUIREMENTS_PATH, 'utf8'))
const sources = JSON.parse(readFileSync(SOURCES_PATH, 'utf8'))
const map = readFileSync(MAP_PATH, 'utf8')

const problems = []

// The source documents.
const documents = new Map()
for (const document of sources.documents) {
  const label = `sources.json ${document.id ?? '(no id)'}`
  for (const key of ['id', 'prefix', 'instrument', 'title', 'short_title', 'url', 'file', 'sha256', 'pages', 'retrieved', 'read']) {
    const value = document[key]
    if (value === undefined || value === null || String(value).trim() === '' || value === 0) problems.push(`${label}: missing ${key}`)
  }
  if (!INSTRUMENTS.includes(document.instrument)) problems.push(`${label}: unknown instrument "${document.instrument}"`)
  if (!/^[0-9a-f]{64}$/.test(document.sha256 ?? '')) problems.push(`${label}: sha256 is not 64 hex characters`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(document.retrieved ?? '')) problems.push(`${label}: retrieved is not an ISO date`)
  if (!/^https:\/\//.test(document.url ?? '')) problems.push(`${label}: url is not an https address`)
  if (documents.has(document.id)) problems.push(`${label}: duplicate id`)
  documents.set(document.id, document)
  if (!map.includes(`[${document.title}](${document.url})`)) problems.push(`${label}: not in the Sources table of docs/REGULATORY_MAP.md`)
  if (!map.includes(document.sha256)) problems.push(`${label}: its sha256 is not in docs/REGULATORY_MAP.md`)
}

// The rows.
const required = ['id', 'source', 'file', 'instrument', 'topic', 'requirement', 'section', 'page', 'quote', 'pack', 'implemented_by']
const seen = new Set()
const used = new Set()
for (const row of rows) {
  const label = row.id ?? '(no id)'
  for (const key of required) {
    const value = row[key]
    if (value === undefined || value === null || String(value).trim() === '' || value === 0) {
      problems.push(`${label}: missing ${key}`)
    }
  }
  if (!/^[A-Z]{2}-\d{3}$/.test(row.id ?? '')) problems.push(`${label}: id is not two letters, a hyphen and three digits`)
  if (seen.has(row.id)) problems.push(`${label}: duplicate id`)
  seen.add(row.id)
  if (!Number.isInteger(row.page) || row.page < 1) problems.push(`${label}: page is not a whole number`)
  if (!Array.isArray(row.review)) problems.push(`${label}: review is not a list`)
  if (!INSTRUMENTS.includes(row.instrument)) problems.push(`${label}: unknown instrument "${row.instrument}"`)
  if (!PACKS.includes(row.pack)) problems.push(`${label}: unknown pack "${row.pack}"`)
  const document = documents.get(row.source)
  if (!document) {
    problems.push(`${label}: source "${row.source}" is not in docs/regulatory/sources.json`)
  } else {
    used.add(document.id)
    if (row.file !== document.file) problems.push(`${label}: file "${row.file}" is not the file of ${document.id}`)
    if (row.instrument !== document.instrument) problems.push(`${label}: instrument "${row.instrument}" differs from ${document.id}`)
    if (!String(row.id).startsWith(`${document.prefix}-`)) problems.push(`${label}: id prefix is not ${document.prefix}, the prefix of ${document.id}`)
    if (Number.isInteger(row.page) && row.page > document.pages) problems.push(`${label}: page ${row.page} is past the end of ${document.id} (${document.pages} pages)`)
  }
  if (!map.includes(`| ${row.id} |`)) problems.push(`${label}: not in docs/REGULATORY_MAP.md`)
}
for (const id of documents.keys()) if (!used.has(id)) problems.push(`sources.json ${id}: no requirement cites it`)

// The Markdown must be what render-map.mjs would write.
let stale = false
try {
  stale = render(map, rows, sources) !== map
} catch (error) {
  problems.push(`docs/REGULATORY_MAP.md: ${error.message}`)
}
if (stale) problems.push('docs/REGULATORY_MAP.md: out of step with requirements.json. Run node scripts/regulatory/render-map.mjs')

for (const p of problems) console.error(p)
const failing = new Set(problems.map((p) => p.split(':')[0]).filter((label) => seen.has(label)))
const byInstrument = {}
for (const row of rows) byInstrument[row.instrument] = (byInstrument[row.instrument] ?? 0) + 1
console.log(`${rows.length - failing.size} of ${rows.length} requirements are fully sourced, from ${documents.size} documents`)
console.log(Object.entries(byInstrument).map(([instrument, count]) => `${instrument} ${count}`).join(', '))
process.exit(problems.length ? 1 : 0)
