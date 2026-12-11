import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { messages } from '../../i18n/messages'
import { recordColumnHeader } from './record-header'

describe('the desk queue record column header (copy pass)', () => {
  const deal = messages.desk.queue.columns.deal
  const sale = messages.dealer.consoleWords.record
  const engagement = messages.csp.consoleWords.record

  it('is the one sector word when every client shares it', () => {
    expect(recordColumnHeader([deal, deal], deal)).toBe('Deal')
    expect(recordColumnHeader([sale], deal)).toBe('Sale')
    expect(recordColumnHeader([engagement, messages.auditors.consoleWords.record], deal)).toBe('Engagement')
  })

  it('names each sector once, in sentence case, for a mixed list', () => {
    expect(recordColumnHeader([deal, sale, deal], deal)).toBe('Deal or sale')
    expect(recordColumnHeader([sale, deal, engagement], deal)).toBe('Sale, deal or engagement')
  })

  it('falls back to the brokerage word for a list with no client words', () => {
    expect(recordColumnHeader([], deal)).toBe('Deal')
  })

  it('is what the queue page puts over the record column, read from every listed client', () => {
    const page = fs.readFileSync(path.resolve(import.meta.dirname, '../../app/desk/(main)/queue/page.tsx'), 'utf8')
    expect(page).toContain('header: recordColumnHeader(')
    expect(page).not.toContain('header: t("queue.columns.deal")')
  })
})
