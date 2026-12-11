/**
 * The box shown right after a link is created repeats that link's own expiry
 * (doors pass, 11 December 2026), as a Dubai date, from the instant the
 * action returned (createPartyLink's expiresAt). The browser check is in
 * e2e/address.spec.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import messages from '@/messages/en/workspace.json'
import { linkReadyUntil } from './SendLinkPanel'

describe('the created link names its own expiry', () => {
  it('fills the words with the Dubai date of the link\'s expiry', () => {
    expect(messages.link.readyUntil).toBe('This link works until {date}.')
    expect(linkReadyUntil(messages.link.readyUntil, '2026-12-18T06:00:00.000Z')).toBe('This link works until 18 December 2026.')
    /* 21:30 UTC on 17 December is already 18 December in Dubai (UTC+4). */
    expect(linkReadyUntil(messages.link.readyUntil, '2026-12-17T21:30:00.000Z')).toBe('This link works until 18 December 2026.')
    expect(linkReadyUntil(messages.link.readyUntil, '2026-12-17T19:30:00.000Z')).toBe('This link works until 17 December 2026.')
  })

  it('is shown in the box from the action\'s own expiresAt, and every surface that sends links gives the words', () => {
    const panel = fs.readFileSync(path.resolve(import.meta.dirname, 'SendLinkPanel.tsx'), 'utf8')
    expect(panel).toContain('setExpiresAt(result.data.expiresAt)')
    expect(panel).toMatch(/data-testid="link-ready-until"[\s\S]*linkReadyUntil\(words\.readyUntil, expiresAt\)/)
    const app = path.resolve(import.meta.dirname, '..', '..', 'app')
    for (const file of ['app/deals/[id]/page.tsx', 'dealer/(sales)/sales/[id]/page.tsx', 'console/scope.ts', 'desk/console/parts.tsx']) {
      expect(fs.readFileSync(path.join(app, file), 'utf8'), file).toMatch(/readyUntil: \w\.raw\('link\.readyUntil'\) as string/)
    }
  })
})
