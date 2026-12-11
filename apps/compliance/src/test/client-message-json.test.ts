/**
 * Which message files a browser bundle carries (payloads pass review, 11
 * December 2026). The bundler keeps the whole of a JSON file that any module
 * of a client component's import graph imports as a value: a named import or
 * one key read changes nothing in the built chunk (the payloads pass saw it
 * for global-error.tsx and system.json). So a pure helper that a client form
 * imports, src/config/name-refusals.ts reading `common.nameRefusal`, put the
 * whole of common.json ("This area is for brokerage teams", "Buyer",
 * "Seller", the staff shell's words) into the chunks of the account, dealer
 * sale and officer forms: a dealer's sales staff's browser carried real
 * estate words, as the built chunks showed.
 *
 * This walks the value imports (not `import type`) of every 'use client' file
 * under src, stopping at server action ('use server') and 'server-only'
 * modules, and holds the message files reached to the two that client modules
 * need, each a file of its own for this reason: the root error page's
 * (fallback.json) and the name refusal words (refusals.json).
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const src = path.resolve(import.meta.dirname, '..')
const messagesDir = path.join(src, 'messages', 'en')

function files(at: string, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
    const full = path.join(at, entry.name)
    if (entry.isDirectory()) files(full, found)
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) found.push(full)
  }
  return found
}

function resolve(from: string, specifier: string): string | null {
  let base: string
  if (specifier.startsWith('@/')) base = path.join(src, specifier.slice(2))
  else if (specifier.startsWith('.')) base = path.resolve(path.dirname(from), specifier)
  else return null
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  return null
}

/** The value imports of a module: static imports and re-exports that are not `type`-only, and dynamic imports. */
function valueImports(file: string): string[] {
  const text = fs.readFileSync(file, 'utf8')
  const found: string[] = []
  for (const match of text.matchAll(/^\s*(import|export)\s+(type\s+)?([^'";]*?\s+from\s+)?'([^']+)'/gm)) {
    if (match[2] === undefined) found.push(match[4]!)
  }
  for (const match of text.matchAll(/\bimport\(\s*'([^']+)'\s*\)/g)) found.push(match[1]!)
  return found
}

function messageFilesReached(): Map<string, string[]> {
  const reached = new Map<string, string[]>()
  const seen = new Set<string>()
  const roots = files(src).filter((file) => /^['"]use client['"]/m.test(fs.readFileSync(file, 'utf8')))
  const walk = (file: string, chain: string[]) => {
    if (seen.has(file)) return
    seen.add(file)
    /* A server action module ('use server') reaches the browser as a reference only, and a 'server-only' module cannot be bundled for it. */
    const text = fs.readFileSync(file, 'utf8')
    if (chain.length > 0 && (/^['"]use server['"]/m.test(text) || /^import 'server-only'/m.test(text))) return
    for (const specifier of valueImports(file)) {
      const target = resolve(file, specifier)
      if (target === null) continue
      if (target.endsWith('.json')) {
        if (path.dirname(target) === messagesDir) {
          const name = path.basename(target)
          reached.set(name, [...(reached.get(name) ?? []), [...chain, file].map((step) => path.relative(src, step)).join(' > ')])
        }
        continue
      }
      walk(target, [...chain, file])
    }
  }
  for (const root of roots) walk(root, [])
  return reached
}

describe('message files in the browser bundles', () => {
  it('finds the client components and follows their imports', () => {
    /* The walker reaches the root error page's own words, so it does read the graph. */
    expect(messageFilesReached().has('fallback.json')).toBe(true)
  })

  it("is the two files of words a client module needs, holding nothing else: no client import graph reaches common.json or any other message file", () => {
    const reached = messageFilesReached()
    const allowed = new Set(['fallback.json', 'refusals.json'])
    const others = [...reached].filter(([name]) => !allowed.has(name))
    expect(others, others.map(([name, chains]) => `${name}: ${chains.join('; ')}`).join('\n')).toEqual([])
    expect(reached.get('fallback.json')).toEqual(['app/global-error.tsx'])
    expect((reached.get('refusals.json') ?? []).every((chain) => chain.endsWith('config/name-refusals.ts'))).toBe(true)
    /* What those two carry: their own words, no sector's, no staff shell's, no report's. */
    const refusals = JSON.parse(fs.readFileSync(path.join(messagesDir, 'refusals.json'), 'utf8')) as Record<string, unknown>
    expect(Object.keys(refusals)).toEqual(['nameRefusal', 'fieldRefusal'])
    for (const name of allowed) {
      const text = fs.readFileSync(path.join(messagesDir, name), 'utf8')
      expect(text, name).not.toMatch(/\b(brokers?|brokerages?|propert(y|ies)|real estate|buyers?|sellers?)\b|This area is for|Sign in as|outbox|Local demo store|\b(REAR|STR|SAR|goAML)\b|suspici|sanction/i)
    }
  })
})
