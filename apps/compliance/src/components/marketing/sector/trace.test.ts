import { readFileSync } from 'node:fs'
import path from 'node:path'
import { aeRealEstate } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import { TRACE, TRACE_OPEN } from './trace'

const root = path.resolve(import.meta.dirname, '../../../../../..')
const rows = new Set((JSON.parse(readFileSync(path.join(root, 'docs/regulatory/requirements.json'), 'utf8')) as { id: string }[]).map((row) => row.id))

function message(key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), marketing)
}

describe('sector page sources', () => {
  it('every traced statement exists and every row it cites exists', () => {
    for (const [key, ids] of Object.entries(TRACE)) {
      expect(typeof message(key), key).toBe('string')
      for (const id of ids) expect(rows.has(id), `${key} cites ${id}`).toBe(true)
    }
    for (const key of Object.keys(TRACE_OPEN)) expect(typeof message(key), key).toBe('string')
  })

  it('every report trigger the pack holds has a title on the page', () => {
    const titles = marketing.realEstate.report.triggers as Record<string, string>
    for (const trigger of aeRealEstate.triggers.filter((item) => item.reportType === 'REAR')) {
      expect(titles[trigger.id.replace('.', '_')], trigger.id).toBeTypeOf('string')
    }
  })

  it('no marketing copy promises an outcome', () => {
    const text = JSON.stringify(marketing.realEstate) + JSON.stringify(marketing.sectorPage)
    for (const phrase of [/guarantee/i, /certified/i, /approved by the ministry/i, /fully compliant/i, /identlayer (approves|clears|files)/i]) expect(text).not.toMatch(phrase)
  })
})
