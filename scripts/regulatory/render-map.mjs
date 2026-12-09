#!/usr/bin/env node
// Regenerates docs/REGULATORY_MAP.md from docs/regulatory/requirements.json
// and docs/regulatory/sources.json.
//
//   node scripts/regulatory/render-map.mjs [--check]
//
// Everything before the line that starts "## Part B" is written by hand and
// is kept as it is, with one exception: the Sources table between the
// <!-- sources:start --> and <!-- sources:end --> markers is rebuilt from
// sources.json. Everything from "## Part B" on is generated. Do not edit the
// generated tables by hand: change the JSON and run this again.
//
// --check writes nothing and exits 1 if the file on disk is out of date.

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MAP_PATH, REQUIREMENTS_PATH, SOURCES_PATH, readJson } from './lib.mjs'

const GENERATED_FROM = '## Part B'
const SOURCES_START = '<!-- sources:start -->'
const SOURCES_END = '<!-- sources:end -->'

/** Parts, in reading order: the law first, then circulars, then guidance, then each sector. */
const PARTS = [
  {
    title: 'The law and the Executive Regulations',
    intro: 'Federal Decree-Law No. 10 of 2025 and Cabinet Resolution No. 134 of 2025. Where a rule appears here and in guidance, this is the row to cite first.',
    match: (row) => row.id.startsWith('FL-') || row.id.startsWith('ER-'),
  },
  {
    title: 'Targeted financial sanctions',
    intro: 'Cabinet Resolution No. 74 of 2020 and the Ministry circulars on sanctions screening and reporting. The Executive Office guidance these circulars refer to has not been read.',
    match: (row) => row.id.startsWith('TF-'),
  },
  {
    title: 'Circulars, registration and penalties for all sectors',
    intro: 'The high-risk countries circular, the due diligence and training circulars, Ministerial Decision No. 253 of 2025 and Cabinet Resolution No. 71 of 2024.',
    match: (row) => row.id.startsWith('CR-') && row.pack === 'ae.common',
  },
  {
    title: 'All MoET-supervised DNFBPs: the Guidelines and goAML registration',
    intro: 'The MoET DNFBP Guidelines of March 2026 and the goAML registration guide. Guidance, not law.',
    match: (row) => row.pack === 'ae.common' && /^(DG|GA|GS)-/.test(row.id),
  },
  {
    title: 'Suspicious transaction and activity reports: guidance and red flag indicators',
    intro: 'The MoET Guidance on STRs/SARs and Red Flag Indicators of March 2026. The red flag rows carry their sector in the section column.',
    match: (row) => row.id.startsWith('SR-'),
  },
  {
    title: 'Real estate agents and brokers',
    intro: 'Circular No. 5 of 2022 on the Real Estate Activity Report and the 2026 supplemental guidance.',
    match: (row) => row.pack === 'ae.real_estate',
  },
  {
    title: 'Dealers in precious metals and stones, and gold refiners',
    intro: 'The 2026 supplemental guidance, Circular No. 8 of 2021 on the DPMS report, Circular No. 2 of 2023, and the responsible gold sourcing rules read ahead of M12.',
    match: (row) => row.pack === 'ae.dpms',
  },
  {
    title: 'Trust and company service providers',
    intro: 'The 2026 supplemental guidance.',
    match: (row) => row.pack === 'ae.csp',
  },
  {
    title: 'Independent accountants and auditors',
    intro: 'The 2026 supplemental guidance.',
    match: (row) => row.pack === 'ae.auditors',
  },
]

/** Topics in the order their sections appear inside a part. */
const TOPICS = [
  ['supervision', 'Supervision'],
  ['scope', 'Scope'],
  ['goaml_registration', 'goAML registration'],
  ['cdd_identification', 'Customer identification'],
  ['beneficial_ownership', 'Beneficial ownership'],
  ['source_of_funds', 'Source of funds'],
  ['edd', 'Enhanced due diligence'],
  ['pep', 'Politically exposed persons'],
  ['high_risk_countries', 'High-risk countries'],
  ['sdd', 'Simplified due diligence'],
  ['screening_tfs', 'Screening and targeted financial sanctions'],
  ['rear', 'Real Estate Activity Report'],
  ['dpmsr', 'Dealers in Precious Metals and Stones Report'],
  ['str_sar', 'Suspicious transaction and activity reports'],
  ['other_reports', 'Other goAML report types'],
  ['tipping_off', 'Tipping off'],
  ['record_keeping', 'Record keeping'],
  ['data_protection', 'Data protection and confidentiality'],
  ['compliance_officer', 'Compliance officer'],
  ['risk_assessment', 'Business-wide risk assessment'],
  ['policies', 'Policies and controls'],
  ['training', 'Training'],
  ['independent_audit', 'Independent audit'],
  ['risk_factor', 'Risk factors'],
  ['red_flag', 'Red flags'],
  ['penalties', 'Penalties'],
  ['gold_sourcing', 'Gold sourcing'],
  ['definition', 'Definitions'],
  ['other', 'Context and definitions'],
]

const INSTRUMENT_LABEL = {
  law: 'Law',
  executive_regulations: 'Executive Regulations',
  cabinet_resolution: 'Cabinet resolution',
  ministerial_decision: 'Ministerial decision',
  circular: 'Circular',
  guidance: 'Guidance',
}

function cell(text) {
  return String(text).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim()
}

/** Review notes stay in the row, after the requirement, as in the first round. */
function requirementCell(row) {
  const review = row.review ?? []
  const corrections = review.filter((note) => /^Page corrected/.test(note))
  const reader = review.filter((note) => !corrections.includes(note))
  let text = cell(row.requirement)
  if (reader.length > 0) text += ` *Second reader: ${reader.map(cell).join('; ')}*`
  for (const note of corrections) text += ` *Correction: ${cell(note)}*`
  return text
}

function compareIds(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

function idRanges(rows) {
  const byPrefix = new Map()
  for (const row of rows) {
    const prefix = row.id.split('-')[0]
    byPrefix.set(prefix, (byPrefix.get(prefix) ?? 0) + 1)
  }
  return [...byPrefix].map(([prefix, count]) => `${prefix} ${count}`).join(', ')
}

export function renderSourcesTable(sources, rows) {
  const counts = new Map()
  for (const row of rows) counts.set(row.source, (counts.get(row.source) ?? 0) + 1)
  const lines = [
    '| Source | Kind | Rows | Read | Retrieved | SHA-256 of the file read |',
    '|---|---|---|---|---|---|',
  ]
  for (const document of sources.documents) {
    const language = document.language === 'ar' ? ', Arabic only' : ''
    lines.push(
      `| [${cell(document.title)}](${document.url}) | ${INSTRUMENT_LABEL[document.instrument]} | ${document.prefix}, ${counts.get(document.id) ?? 0} | ${document.pages} ${document.pages === 1 ? 'page' : 'pages'}, ${document.read}${language} | ${document.retrieved} | \`${document.sha256}\` |`,
    )
  }
  return lines.join('\n')
}

export function renderParts(rows, sources) {
  const titles = new Map(sources.documents.map((document) => [document.id, document.short_title]))
  const topicKeys = new Set(TOPICS.map(([key]) => key))
  const placed = new Set()
  const out = []
  for (const [index, part] of PARTS.entries()) {
    const letter = String.fromCharCode('B'.charCodeAt(0) + index)
    const partRows = rows.filter((row) => !placed.has(row.id) && part.match(row))
    for (const row of partRows) placed.add(row.id)
    out.push(`## Part ${letter}. ${part.title}`, '', `${part.intro} ${partRows.length} rows (${idRanges(partRows)}).`, '')
    for (const [topic, heading] of TOPICS) {
      const topicRows = partRows.filter((row) => row.topic === topic).sort(compareIds)
      if (topicRows.length === 0) continue
      out.push(`### ${heading}`, '', '| Id | Requirement | Source | Quote | Implemented by |', '|---|---|---|---|---|')
      for (const row of topicRows) {
        const title = titles.get(row.source)
        if (!title) throw new Error(`${row.id}: source "${row.source}" is not in sources.json`)
        out.push(
          `| ${row.id} | ${requirementCell(row)} | ${cell(title)}, ${cell(row.section)}, p. ${row.page} | "${cell(row.quote)}" | ${cell(row.implemented_by)} |`,
        )
      }
      out.push('')
    }
  }
  const missing = rows.filter((row) => !placed.has(row.id))
  if (missing.length > 0) throw new Error(`Rows that fit no part: ${missing.slice(0, 10).map((row) => row.id).join(', ')}`)
  const unknown = rows.filter((row) => !topicKeys.has(row.topic))
  if (unknown.length > 0) throw new Error(`Rows with a topic that has no section: ${unknown.slice(0, 10).map((row) => `${row.id} (${row.topic})`).join(', ')}`)
  return `${out.join('\n').trimEnd()}\n`
}

export function render(current, rows, sources) {
  const cut = current.search(new RegExp(`^${GENERATED_FROM}`, 'm'))
  if (cut === -1) throw new Error(`docs/REGULATORY_MAP.md has no line starting "${GENERATED_FROM}"`)
  let head = current.slice(0, cut)
  const start = head.indexOf(SOURCES_START)
  const end = head.indexOf(SOURCES_END)
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`The head of docs/REGULATORY_MAP.md needs the ${SOURCES_START} and ${SOURCES_END} markers around its Sources table`)
  }
  head = `${head.slice(0, start + SOURCES_START.length)}\n${renderSourcesTable(sources, rows)}\n${head.slice(end)}`
  return `${head}${renderParts(rows, sources)}`
}

function main() {
  const check = process.argv.includes('--check')
  const current = readFileSync(MAP_PATH, 'utf8')
  const rows = readJson(REQUIREMENTS_PATH)
  const next = render(current, rows, readJson(SOURCES_PATH))
  if (next === current) {
    console.log(`docs/REGULATORY_MAP.md is up to date (${rows.length} rows).`)
    return
  }
  if (check) {
    console.error('docs/REGULATORY_MAP.md is out of date. Run node scripts/regulatory/render-map.mjs.')
    process.exit(1)
  }
  writeFileSync(MAP_PATH, next)
  console.log(`Wrote docs/REGULATORY_MAP.md (${rows.length} rows).`)
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) main()
