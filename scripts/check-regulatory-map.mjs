#!/usr/bin/env node
// Fails if any requirement in the regulatory map lacks a source, section, page,
// quote or implementing table, or if an id in the JSON is missing from the Markdown.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const rows = JSON.parse(readFileSync(resolve(root, 'docs/regulatory/requirements.json'), 'utf8'))
const map = readFileSync(resolve(root, 'docs/REGULATORY_MAP.md'), 'utf8')

const required = ['id', 'source', 'topic', 'requirement', 'section', 'page', 'quote', 'pack', 'implemented_by']
const problems = []
const seen = new Set()
for (const row of rows) {
  for (const key of required) {
    const value = row[key]
    if (value === undefined || value === null || String(value).trim() === '' || value === 0) {
      problems.push(`${row.id ?? '(no id)'}: missing ${key}`)
    }
  }
  if (seen.has(row.id)) problems.push(`${row.id}: duplicate id`)
  seen.add(row.id)
  if (!map.includes(`| ${row.id} |`)) problems.push(`${row.id}: not in docs/REGULATORY_MAP.md`)
}
for (const p of problems) console.error(p)
console.log(`${rows.length - new Set(problems.map((p) => p.split(':')[0])).size} of ${rows.length} requirements are fully sourced`)
process.exit(problems.length ? 1 : 0)
