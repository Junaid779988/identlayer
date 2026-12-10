import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { assertNoTippingOff, contrastRatio, EMAIL_TOKEN_SOURCES, EMAIL_TOKENS, emailAccent, emailLogoSize, renderEmail, tippingOffWords, TippingOffEmailError } from './email'

const here = path.dirname(fileURLToPath(import.meta.url))
const tokens = fs.readFileSync(path.resolve(here, '../../../ui/tokens.css'), 'utf8')

function token(name: string): string {
  const match = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)
  if (!match) throw new Error(`No token ${name}`)
  return match[1]!.trim()
}

describe('email tokens', () => {
  it('every copied value equals its token in packages/ui/tokens.css', () => {
    for (const [key, name] of Object.entries(EMAIL_TOKEN_SOURCES)) {
      expect(EMAIL_TOKENS[key as keyof typeof EMAIL_TOKENS], key).toBe(token(name))
    }
  })

  it('the action colour is the token behind --action', () => {
    expect(token('--action')).toBe('var(--cobalt-600)')
  })
})

describe('brokerage accent', () => {
  it('a dark enough accent is used, a light one or a malformed one falls back to the brand action colour', () => {
    expect(emailAccent('#0A6B5E')).toBe('#0a6b5e')
    expect(emailAccent('#ffeb3b')).toBe(EMAIL_TOKENS.action)
    expect(emailAccent('red; background:url(x)')).toBe(EMAIL_TOKENS.action)
    expect(emailAccent(null)).toBe(EMAIL_TOKENS.action)
  })

  it('white on the brand action colour meets AA', () => {
    expect(contrastRatio(EMAIL_TOKENS.action, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })
})

describe('renderEmail', () => {
  const content = {
    from: 'Demo Realty <b>',
    heading: 'Where your deals stand',
    paragraphs: ['One line & another.'],
    items: ['Demo Marina, unit 4: cleared'],
    action: { label: 'Open the workspace', url: 'https://app.example/app' },
    footer: 'Sent by identlayer for Demo Realty.',
    accent: '#0a6b5e',
  }

  it('escapes every given string and uses the accent on the rule and the button', () => {
    const { html } = renderEmail(content)
    expect(html).toContain('Demo Realty &lt;b&gt;')
    expect(html).toContain('One line &amp; another.')
    expect(html).toContain('border-top:4px solid #0a6b5e')
    expect(html).toContain('background:#0a6b5e')
    expect(html).toContain('href="https://app.example/app"')
    expect(html).toContain('<html lang="en">')
  })

  it('has a plain text part with the same words and the address written out', () => {
    const { text } = renderEmail(content)
    expect(text).toContain('Where your deals stand')
    expect(text).toContain('- Demo Marina, unit 4: cleared')
    expect(text).toContain('Open the workspace: https://app.example/app')
    expect(text).not.toMatch(/<(p|a|li|ul|h1)\b/)
  })

  it('drops an action whose address is not http or https', () => {
    const rendered = renderEmail({ ...content, action: { label: 'Open', url: 'javascript:alert(1)' } })
    expect(rendered.html).not.toContain('javascript')
    expect(rendered.text).not.toContain('javascript')
  })

  it('puts the logo at the top in place of the name, with the name as its alternative text, scaled to 40 high and at most 200 wide', () => {
    const { html, text } = renderEmail({ ...content, logo: { contentId: 'brand-logo', width: 480, height: 120 } })
    expect(html).toContain('<img src="cid:brand-logo" alt="Demo Realty &lt;b&gt;" width="160" height="40"')
    expect(html).not.toContain('font-weight:600;color:#15203a;">Demo Realty')
    /* The plain text part still starts with the name. */
    expect(text.split('\n')[0]).toBe('Demo Realty <b>')
    expect(emailLogoSize(1000, 100)).toEqual({ width: 200, height: 20 })
    expect(emailLogoSize(64, 32)).toEqual({ width: 64, height: 32 })
  })

  it('falls back to the name in text when the logo cannot be used', () => {
    for (const logo of [null, { contentId: 'bad id"><script>', width: 100, height: 40 }, { contentId: 'brand-logo', width: 0, height: 40 }, { contentId: 'brand-logo', width: Number.NaN, height: 40 }]) {
      const { html } = renderEmail({ ...content, logo })
      expect(html).not.toContain('<img')
      expect(html).not.toContain('<script>')
      expect(html).toContain('Demo Realty &lt;b&gt;</p>')
    }
  })
})

describe('tipping-off sweep', () => {
  it('finds report, suspicion, hold and freeze words and report codes', () => {
    for (const text of ['A report is due', 'suspicious activity', 'The deal is on hold', 'Funds frozen', 'STR draft', 'goAML', 'legal hold placed', 'under investigation', 'sanctions match']) {
      expect(tippingOffWords(text), text).not.toEqual([])
    }
  })

  it('leaves ordinary words alone', () => {
    for (const text of ['Your deal is cleared', 'The link holder', 'A household name', 'Strategy meeting', 'Complete your checks', 'A deadline in your queue is due today']) {
      expect(tippingOffWords(text), text).toEqual([])
    }
  })

  it('assertNoTippingOff reads the subject, the text and the HTML without its tags', () => {
    expect(() => assertNoTippingOff({ subject: 'Hello', text: 'Fine', html: '<p data-x="report">Fine</p>' })).not.toThrow()
    expect(() => assertNoTippingOff({ subject: 'Hello', text: 'Fine', html: '<p>A report</p>' })).toThrow(TippingOffEmailError)
  })

  /* Review of the jobs pass: a brokerage called "Demo Holding Realty" stopped every email it sends, officer reminders included. */
  it('names the reader already knows are not read as words; everything else still is', () => {
    const name = 'Demo Holding & Flag Realty'
    const email = renderEmail({ from: name, heading: 'Your update', paragraphs: [`${name} has an update`], footer: `Sent by ${name}`, accent: null })
    const parts = { subject: `${name} update`, ...email }
    expect(() => assertNoTippingOff(parts)).toThrow(TippingOffEmailError)
    expect(() => assertNoTippingOff(parts, [name])).not.toThrow()
    expect(() => assertNoTippingOff({ ...parts, text: `${parts.text}\nA report exists` }, [name])).toThrow(TippingOffEmailError)
    /* A name is removed whole, never a part of a word around it. */
    expect(() => assertNoTippingOff({ subject: 'Hold', text: '', html: '' }, ['Ho', 'H'])).toThrow(TippingOffEmailError)
    expect(() => assertNoTippingOff({ subject: 'On hold', text: '', html: '' }, [''])).toThrow(TippingOffEmailError)
  })
})
