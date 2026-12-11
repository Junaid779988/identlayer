/**
 * Review of the catalogue pass (11 December 2026). A fingerprint names one
 * record's content (brief 6.7: "each entry has a fingerprint that never
 * changes"), so the style guide must never show one hash on two different
 * entries: that would teach a reader that a screening and a report draft can
 * share a fingerprint. The catalogue pass drew its REAR draft with the
 * screening entry's hash (`HASHES.screening`); this test failed on that.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DesignGuide } from './DesignGuide'

function spineEntries(html: string): Array<{ id: string; summary: string; hash: string }> {
  const parts = html.split(/<li[^>]*\sid="evidence-/).slice(1)
  return parts.map((part) => {
    const id = part.slice(0, part.indexOf('"'))
    const summary = /class="text-label text-ink">(.*?)<\/div>/.exec(part)?.[1] ?? ''
    const hash = /font-mono[^>]*>(?:<[^>]+>)*([0-9a-f]{8})\b/.exec(part)?.[1] ?? ''
    return { id, summary, hash }
  })
}

describe('fingerprints on /design', () => {
  it('finds the spines and their hashes', () => {
    const entries = spineEntries(renderToStaticMarkup(<DesignGuide />))
    expect(entries.length).toBeGreaterThanOrEqual(6)
    for (const entry of entries) expect(entry.hash, entry.id).toMatch(/^[0-9a-f]{8}$/)
  })

  it('never shows one hash on two different entries', () => {
    const bySummary = new Map<string, Set<string>>()
    for (const entry of spineEntries(renderToStaticMarkup(<DesignGuide />))) {
      const set = bySummary.get(entry.hash) ?? new Set<string>()
      set.add(entry.summary)
      bySummary.set(entry.hash, set)
    }
    const shared = [...bySummary].filter(([, summaries]) => summaries.size > 1).map(([hash, summaries]) => `${hash}: ${[...summaries].join(' | ')}`)
    expect(shared).toEqual([])
  })
})
