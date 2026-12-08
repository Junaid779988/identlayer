#!/usr/bin/env node
// Checks every text/background pair the design system allows against WCAG 2.2 AA.
// Reads packages/ui/tokens.css so the tokens stay the single source of truth.
// Exit code 1 on any miss, so it can gate the build.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(resolve(root, process.argv[2] ?? 'packages/ui/tokens.css'), 'utf8')
const tokens = Object.fromEntries(
  [...css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2].toLowerCase()]),
)

const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255)
}
export const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const TEXT = 4.5 // normal text
const LARGE = 3 // 24px+, or 18.66px+ bold
const UI = 3 // icons, focus rings, meaningful graphics

const pairs = []
const add = (fg, bg, min, use) => pairs.push({ fg, bg, min, use })

for (const bg of ['canvas', 'mist']) {
  add('ink', bg, TEXT, 'primary text')
  add('ink-2', bg, TEXT, 'secondary text')
  add('cobalt-700', bg, TEXT, 'links')
  add('cobalt-500', bg, UI, 'focus ring')
}
add('canvas', 'cobalt-600', TEXT, 'primary button label')
add('canvas', 'cobalt-700', TEXT, 'primary button label, pressed')
add('ink', 'cobalt-50', TEXT, 'decision card body')
add('ink-2', 'cobalt-50', TEXT, 'decision card secondary text')
add('cobalt-500', 'cobalt-50', UI, 'focus ring on decision card')

const families = {
  cobalt: ['50', '100'],
  lagoon: ['50', '100'],
  saffron: ['50', '100'],
  iris: ['50', '100'],
  rose: ['50', '100'],
  cleared: ['50'],
  hold: ['50'],
  declined: ['50'],
}
for (const [family, tints] of Object.entries(families)) {
  for (const t of tints) add(`${family}-700`, `${family}-${t}`, TEXT, `text on ${family} tint`)
  add(`${family}-700`, 'canvas', TEXT, `${family} text on a card face`)
  add(`${family}-500`, 'canvas', UI, `${family} icon, dot or filled segment on a card face`)
  add(`${family}-500`, `${family}-50`, UI, `${family} icon on its tint`)
  add('ink', `${family}-50`, TEXT, `primary text on ${family} summary card`)
  add('ink-2', `${family}-50`, TEXT, `secondary text on ${family} summary card`)
}

let failed = 0
for (const p of pairs) {
  const fg = tokens[p.fg]
  const bg = tokens[p.bg]
  if (!fg || !bg) {
    console.error(`MISSING  ${p.fg} on ${p.bg}: token not found`)
    failed++
    continue
  }
  const r = ratio(fg, bg)
  const ok = r >= p.min
  if (!ok) failed++
  if (!ok || process.argv.includes('--all')) {
    console.log(`${ok ? 'pass' : 'FAIL'}  ${r.toFixed(2).padStart(5)} (needs ${p.min})  ${p.fg} on ${p.bg}  ${p.use}`)
  }
}
console.log(`${pairs.length - failed} of ${pairs.length} pairs pass WCAG 2.2 AA`)
process.exit(failed ? 1 : 0)
