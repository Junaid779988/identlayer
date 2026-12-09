#!/usr/bin/env node
// Merges the round-two extractions into docs/regulatory/requirements.json.
//
//   node scripts/regulatory/merge.mjs <round2-dir> [--check]
//
// Re-runnable. Ids are stable: a row keeps its id for as long as its file,
// section, page and quote stay the same, whatever happens to the rows around
// it. A row whose key is new gets the next free number of its prefix. Rows
// already in requirements.json are never renumbered and never removed. If a
// later extraction drops a row, the row stays and is reported, so a rule that
// cites it does not lose its source without someone deciding so.
//
// --check writes nothing and exits 1 if a merge would change the file.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { INSTRUMENTS, PACKS, REQUIREMENTS_PATH, ROW_FIELDS, readJson } from './lib.mjs'

/** Round-two extraction files, in the order their rows are appended. */
const EXTRACTIONS = [
  { key: 'law', prefix: 'FL' },
  { key: 'regs', prefix: 'ER' },
  { key: 'tfs', prefix: 'TF' },
  { key: 'circulars', prefix: 'CR' },
  { key: 'strsar', prefix: 'SR' },
  { key: 'dpms', prefix: 'DP' },
  { key: 'tcsp', prefix: 'TC' },
  { key: 'iaa', prefix: 'AA' },
]

/** Every source text: its slug in the `source` field, its instrument and its pack. */
export const FILES = {
  'dnfbp-guidelines-2026-03.txt': { source: 'dnfbp-guidelines', instrument: 'guidance', pack: 'ae.common' },
  're-supplemental-guidance-2026.txt': { source: 're-supplemental', instrument: 'guidance', pack: 'ae.real_estate' },
  'goaml-registration-guide.txt': { source: 'goaml-registration', instrument: 'guidance', pack: 'ae.common' },
  'ministerial-decree-68-2024-gold.txt': { source: 'decree-68-2024', instrument: 'ministerial_decision', pack: 'ae.dpms' },
  'gold-due-diligence-regulations-v9.txt': { source: 'gold-sourcing', instrument: 'ministerial_decision', pack: 'ae.dpms' },
  'federal-decree-law-10-2025.txt': { source: 'decree-law-10-2025', instrument: 'law', pack: 'ae.common' },
  'cabinet-resolution-134-2025-executive-regulations.txt': { source: 'cabinet-resolution-134-2025', instrument: 'executive_regulations', pack: 'ae.common' },
  'cabinet-resolution-74-2020-tfs.txt': { source: 'cabinet-resolution-74-2020', instrument: 'cabinet_resolution', pack: 'ae.common' },
  'cabinet-resolution-71-2024-penalties.txt': { source: 'cabinet-resolution-71-2024', instrument: 'cabinet_resolution', pack: 'ae.common' },
  'ministerial-decision-253-2025-dnfbp-registration-ar.txt': { source: 'ministerial-decision-253-2025', instrument: 'ministerial_decision', pack: 'ae.common' },
  'circular-05-2021-tfs-goaml.txt': { source: 'circular-05-2021', instrument: 'circular', pack: 'ae.common' },
  'circular-02-2022-tfs-requirements.txt': { source: 'circular-02-2022', instrument: 'circular', pack: 'ae.common' },
  'circular-03-2025-screening.txt': { source: 'circular-03-2025', instrument: 'circular', pack: 'ae.common' },
  'circular-07-2025-un-sanctions-reimposition.txt': { source: 'circular-07-2025', instrument: 'circular', pack: 'ae.common' },
  'circular-06-2025-risk-based-cdd-sdd.txt': { source: 'circular-06-2025', instrument: 'circular', pack: 'ae.common' },
  'circular-02-2025-training.txt': { source: 'circular-02-2025', instrument: 'circular', pack: 'ae.common' },
  'moet-aml-002-2026.txt': { source: 'moet-aml-002-2026', instrument: 'circular', pack: 'ae.common' },
  'circular-05-2022-rear.txt': { source: 'circular-05-2022', instrument: 'circular', pack: 'ae.real_estate' },
  'str-sar-red-flags-2026.txt': { source: 'str-sar-guidance', instrument: 'guidance', pack: 'ae.common' },
  'dpms-supplemental-guidance-2026.txt': { source: 'dpms-supplemental', instrument: 'guidance', pack: 'ae.dpms' },
  'circular-08-2021-dpms-goaml.txt': { source: 'circular-08-2021', instrument: 'circular', pack: 'ae.dpms' },
  'circular-02-2023-dpms-data-disclosure.txt': { source: 'circular-02-2023', instrument: 'circular', pack: 'ae.dpms' },
  'tcsp-supplemental-guidance-2026.txt': { source: 'tcsp-supplemental', instrument: 'guidance', pack: 'ae.csp' },
  'iaa-supplemental-guidance-2026.txt': { source: 'iaa-supplemental', instrument: 'guidance', pack: 'ae.auditors' },
}

/**
 * Corrections to rows already in the file, found by verify-quotes.mjs. The id
 * never changes. Each correction says what was wrong and is recorded in the
 * row's review list, so the change can be traced.
 */
const CORRECTIONS = [
  {
    id: 'DG-317',
    set: { page: 64 },
    review:
      'Page corrected from 63 to 64 on 9 December 2026. The heading "High-Risk Country Transaction Report (HRC)" is on PDF page 63, but the quoted sentence is on page 64. Found by scripts/regulatory/verify-quotes.mjs.',
  },
]

const FILE_BY_SOURCE = Object.fromEntries(Object.entries(FILES).map(([file, info]) => [info.source, file]))

/** The table or function each topic is implemented by, as in the first-round rows. */
const IMPLEMENTED_BY = {
  supervision: '`SectorPack.supervisor`, `organizations.type`',
  scope: '`SectorPack.scope`, `organizations.type`',
  definition: 'context only',
  other: 'context only',
  screening_tfs: '`screenings`, `match_decisions`, `reports`',
  risk_assessment: '`programme_documents` (M8)',
  cdd_identification: '`parties`, `verifications`, `cddCompleteness()`',
  compliance_officer: '`officer_approvals`, `memberships`',
  policies: '`programme_documents` (M8)',
  red_flag: '`SectorPack.redFlags`',
  str_sar: '`reports`, `requiredReports()`',
  record_keeping: '`events`, `files`, `retentionUntil()`',
  tipping_off: 'row-level security on `reports`, agent status view',
  goaml_registration: '`organizations.goaml_org_reference`, onboarding checklist',
  risk_factor: '`SectorPack.riskFactors`, `assessRisk()`',
  gold_sourcing: '`ae.dpms` pack (M12)',
  beneficial_ownership: '`party_links`, `cddCompleteness()`',
  source_of_funds: '`source_of_funds`, `cddCompleteness()`',
  edd: '`risk_assessments`, `decisions`, `assessRisk()`',
  penalties: 'context only: guides',
  independent_audit: '`programme_documents`, inspection pack (M7, M8)',
  other_reports: '`reports`, `requiredReports()`',
  training: '`training_records` (M8)',
  pep: '`screenings`, `assessRisk()`, `decisions`',
  sdd: '`cddCompleteness()`, `decisions`',
  rear: '`payments`, `evaluateTriggers()`, `reports`',
  dpmsr: '`payments`, `evaluateTriggers()`, `reports`',
  high_risk_countries: '`sectors/data/ae-high-risk-countries.ts`, `assessRisk()`, `evaluateTriggers()`',
  data_protection: 'row-level security, `docs/DATA.md`',
}

/** Packs that are not built yet say so in front of the implementing table. */
const PACK_NOTE = {
  'ae.dpms': '`ae.dpms` pack (M12); ',
  'ae.csp': '`ae.csp` pack; ',
  'ae.auditors': '`ae.auditors` pack; ',
}

function implementedBy(topic, pack) {
  const base = IMPLEMENTED_BY[topic]
  if (!base) throw new Error(`No implementing table is mapped for topic "${topic}". Add it to IMPLEMENTED_BY in merge.mjs.`)
  const note = PACK_NOTE[pack] ?? ''
  return base.startsWith('`ae.dpms`') ? base : `${note}${base}`
}

function rowKey(row) {
  return JSON.stringify([row.file, row.section, row.page, row.quote])
}

function ordered(row) {
  const out = {}
  for (const field of ROW_FIELDS) out[field] = row[field]
  for (const field of Object.keys(row)) if (!(field in out)) out[field] = row[field]
  return out
}

function reviewList(value) {
  if (Array.isArray(value)) return value
  if (typeof value === 'string' && value.trim() !== '') return [value]
  return []
}

export function merge(existing, round2Dir) {
  const problems = []
  const rows = []
  // 1. Rows already in the file keep their id and their place.
  for (const row of existing) {
    const file = row.file ?? FILE_BY_SOURCE[row.source]
    const info = FILES[file]
    if (!info) {
      problems.push(`${row.id}: no source text is mapped for source "${row.source}"`)
      rows.push(row)
      continue
    }
    rows.push(ordered({ ...row, file, instrument: row.instrument ?? info.instrument }))
  }
  for (const correction of CORRECTIONS) {
    const index = rows.findIndex((row) => row.id === correction.id)
    if (index === -1) {
      problems.push(`${correction.id}: correction names a row that does not exist`)
      continue
    }
    const row = rows[index]
    const review = row.review.includes(correction.review) ? row.review : [...row.review, correction.review]
    rows[index] = { ...row, ...correction.set, review }
  }

  const byPrefixKey = new Map()
  const highest = new Map()
  for (const row of rows) {
    const [prefix, number] = row.id.split('-')
    highest.set(prefix, Math.max(highest.get(prefix) ?? 0, Number(number)))
    byPrefixKey.set(`${prefix}|${rowKey(row)}`, row)
  }

  const stats = {}
  const seenIds = new Set()
  for (const { key, prefix } of EXTRACTIONS) {
    const path = resolve(round2Dir, `${key}.json`)
    stats[prefix] = { added: 0, updated: 0, unchanged: 0, orphaned: 0 }
    if (!existsSync(path)) {
      problems.push(`${path}: not found`)
      continue
    }
    const extraction = readJson(path)
    for (const [index, item] of extraction.requirements.entries()) {
      const info = FILES[item.file]
      if (!info) {
        problems.push(`${key}.json row ${index}: unknown file "${item.file}"`)
        continue
      }
      const candidate = {
        source: info.source,
        file: item.file,
        instrument: info.instrument,
        topic: item.topic,
        requirement: item.requirement,
        section: item.section,
        page: item.page,
        quote: item.quote,
        applies_to: item.applies_to ?? '',
        notes: item.notes ?? '',
        review: reviewList(item.review),
        pack: info.pack,
        implemented_by: implementedBy(item.topic, info.pack),
      }
      const mapKey = `${prefix}|${rowKey(candidate)}`
      const found = byPrefixKey.get(mapKey)
      if (found && seenIds.has(found.id)) {
        problems.push(`${key}.json row ${index}: same file, section, page and quote as ${found.id}; give the row a distinct quote`)
        continue
      }
      if (found) {
        const next = ordered({ ...candidate, id: found.id })
        const changed = JSON.stringify(next) !== JSON.stringify(found)
        stats[prefix][changed ? 'updated' : 'unchanged'] += 1
        rows[rows.indexOf(found)] = next
        byPrefixKey.set(mapKey, next)
        seenIds.add(found.id)
      } else {
        const number = (highest.get(prefix) ?? 0) + 1
        highest.set(prefix, number)
        const id = `${prefix}-${String(number).padStart(3, '0')}`
        const next = ordered({ ...candidate, id })
        rows.push(next)
        byPrefixKey.set(mapKey, next)
        seenIds.add(id)
        stats[prefix].added += 1
      }
    }
    for (const row of rows) {
      if (row.id.startsWith(`${prefix}-`) && !seenIds.has(row.id)) stats[prefix].orphaned += 1
    }
  }

  for (const row of rows) {
    if (!INSTRUMENTS.includes(row.instrument)) problems.push(`${row.id}: unknown instrument "${row.instrument}"`)
    if (!PACKS.includes(row.pack)) problems.push(`${row.id}: unknown pack "${row.pack}"`)
  }
  return { rows, stats, problems }
}

function main() {
  const args = process.argv.slice(2)
  const check = args.includes('--check')
  const dir = args.find((arg) => !arg.startsWith('--'))
  if (!dir) {
    console.error('Usage: node scripts/regulatory/merge.mjs <round2-dir> [--check]')
    process.exit(2)
  }
  const before = readFileSync(REQUIREMENTS_PATH, 'utf8')
  const { rows, stats, problems } = merge(JSON.parse(before), resolve(dir))
  for (const problem of problems) console.error(problem)
  if (problems.length > 0) process.exit(1)

  const after = `${JSON.stringify(rows, null, 1)}\n`
  const counts = {}
  for (const row of rows) counts[row.id.split('-')[0]] = (counts[row.id.split('-')[0]] ?? 0) + 1
  for (const [prefix, stat] of Object.entries(stats)) {
    console.log(`${prefix}: ${stat.added} added, ${stat.updated} updated, ${stat.unchanged} unchanged${stat.orphaned ? `, ${stat.orphaned} no longer in the extraction (kept)` : ''}`)
  }
  console.log(`Rows per prefix: ${Object.entries(counts).map(([prefix, count]) => `${prefix} ${count}`).join(', ')}. Total ${rows.length}.`)
  if (after === before) {
    console.log('requirements.json is up to date.')
    return
  }
  if (check) {
    console.error('requirements.json is out of date. Run the merge without --check.')
    process.exit(1)
  }
  writeFileSync(REQUIREMENTS_PATH, after)
  console.log('Wrote docs/regulatory/requirements.json. Now run render-map.mjs.')
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) main()
