// Shared helpers for the regulatory tool set. Plain Node, no dependencies.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const REQUIREMENTS_PATH = resolve(ROOT, 'docs/regulatory/requirements.json')
export const SOURCES_PATH = resolve(ROOT, 'docs/regulatory/sources.json')
export const MAP_PATH = resolve(ROOT, 'docs/REGULATORY_MAP.md')

export const INSTRUMENTS = ['law', 'executive_regulations', 'cabinet_resolution', 'ministerial_decision', 'circular', 'guidance']
export const PACKS = ['ae.common', 'ae.real_estate', 'ae.dpms', 'ae.csp', 'ae.auditors']

/** Field order of a row in requirements.json. */
export const ROW_FIELDS = [
  'id', 'source', 'file', 'instrument', 'topic', 'requirement', 'section', 'page', 'quote',
  'applies_to', 'notes', 'review', 'pack', 'implemented_by',
]

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

/**
 * The comparison form of a quote or a source text: quote characters and
 * apostrophes of every shape become straight ones, invisible direction marks
 * are dropped, and every run of whitespace becomes one space. Nothing else
 * changes, so a quote must otherwise match character for character.
 */
export function normalise(text) {
  return text
    .replace(/[‎‏‪-‮⁦-⁩﻿­]/g, '')
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

const PAGE_MARKER = /^===== PDF page (\d+) =====$/gm

/** Splits an extracted text into pages by its "===== PDF page N =====" markers. */
export function splitPages(text) {
  const pages = new Map()
  const markers = [...text.matchAll(PAGE_MARKER)]
  for (const [index, marker] of markers.entries()) {
    const start = marker.index + marker[0].length
    const end = index + 1 < markers.length ? markers[index + 1].index : text.length
    pages.set(Number(marker[1]), text.slice(start, end))
  }
  return pages
}

/** The text with its page markers removed, so a quote may run across a page break. */
export function withoutMarkers(text) {
  return text.replace(PAGE_MARKER, ' ')
}
