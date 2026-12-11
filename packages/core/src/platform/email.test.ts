import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { assertNoTippingOff, checkBaseUrl, contrastRatio, EMAIL_LINK_PATHS, EMAIL_TOKEN_SOURCES, EMAIL_TOKENS, emailAccent, emailLogoSize, isAllowedEmailLink, nameRefusal, renderEmail, tippingOffWords, TippingOffEmailError } from './email'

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

/* Email pass: the random token in a party link or invitation address could hold a refused word ("-hold-", "_STR_") and stop a real email. */
describe('links in an email', () => {
  const BASE = 'https://demo.identlayer.test'
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  /* Seeded, so a failure names a token that can be replayed. */
  function prng(seed: number): () => number {
    let state = seed >>> 0
    return () => {
      state = (state + 0x6d2b79f5) >>> 0
      let t = state
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  const BANNED = ['report', 'Reported', 'filing', 'suspicion', 'goaml', 'FIU', 'STR', 'SAR', 'hold', 'holding', 'investigate', 'freeze', 'frozen', 'sanctions', 'match', 'flagged', 'terrorism', 'police']
  function tokens(count: number): string[] {
    const next = prng(20261210)
    const pick = () => ALPHABET[Math.floor(next() * ALPHABET.length)] ?? 'A'
    const random = (length: number) => Array.from({ length }, pick).join('')
    const out: string[] = []
    for (let i = 0; i < count; i += 1) {
      const word = BANNED[i % BANNED.length] ?? 'report'
      const shape = i % 6
      /* Plain random, then a refused word at the start, at the end, alone, between dashes and between underscores. */
      if (shape === 0) out.push(random(43))
      else if (shape === 1) out.push(`${word}${random(43 - word.length)}`)
      else if (shape === 2) out.push(`${random(43 - word.length - 1)}-${word}`)
      else if (shape === 3) out.push(word)
      else if (shape === 4) out.push(`${random(10)}-${word}-${random(20)}`)
      else out.push(`${random(10)}_${word}_${random(20)}`)
    }
    return out
  }
  /* Shaped like the party link email: the address in the plain text and on the button. */
  function linkEmail(url: string, extra = '') {
    const text = `Demo Realty asks you to complete a few steps.${extra}\n\n${url}\n\nThis link stops working on 12 December 2026.`
    const { html } = renderEmail({ from: 'Demo Realty', heading: 'Complete your checks', paragraphs: ['Demo Realty asks you to complete a few steps.' + extra], action: { label: 'Start', url }, footer: 'Sent by Demo Realty', accent: null })
    return { subject: 'Demo Realty: complete your checks', text, html, links: [url] }
  }

  it('our own paths carry no refused word', () => {
    for (const path of EMAIL_LINK_PATHS) expect(tippingOffWords(path.source.replace(/\\\//g, ' ')), path.source).toEqual([])
  })

  it('a token never stops an email, however it is made, and the template words are still read', () => {
    const all = tokens(6000)
    let tokensWithWords = 0
    for (const token of all) {
      for (const url of [`${BASE}/l/${token}`, `${BASE}/invite/${token}`, `http://localhost:3381/l/${token}`]) {
        const email = linkEmail(url)
        expect(() => assertNoTippingOff(email, ['Demo Realty']), url).not.toThrow()
        /* The same email with one refused word in its own copy is stopped, whatever the token. */
        expect(() => assertNoTippingOff(linkEmail(url, ' A report exists.'), ['Demo Realty']), url).toThrow(TippingOffEmailError)
      }
      if (tippingOffWords(token.replace(/[-_]/g, ' ')).length > 0) tokensWithWords += 1
    }
    /* The generator did make tokens that read as refused words. */
    expect(tokensWithWords).toBeGreaterThan(3000)
    /* Unlisted, such a token is read as words (the hole this closes). */
    const { links: _links, ...unlisted } = linkEmail(`${BASE}/l/abc-hold-xyz`)
    expect(() => assertNoTippingOff(unlisted, ['Demo Realty'])).toThrow(TippingOffEmailError)
    /*
     * 36,000 checks at about 1.8 ms each on this machine: about 65 s alone. It
     * timed out at the 5 s default in a full run, then at 60 s in the
     * integration of the country, writes, payloads and site passes (alone as
     * well as in `pnpm check`), with no change to the check. The budget is
     * room for the work, not part of what is asserted.
     */
  }, 240_000)

  it('only our own paths, whole, may be linked', () => {
    for (const url of [`${BASE}/l/abc`, `${BASE}/invite/abc`, `${BASE}/app`, `${BASE}/console/queue`, `${BASE}/desk/queue`, `${BASE}/developer`, 'http://localhost:3381/app']) expect(isAllowedEmailLink(url), url).toBe(true)
    for (const url of [
      `${BASE}/l/abc/report`,
      `${BASE}/l/abc?x=1`,
      `${BASE}/l/abc#hold`,
      `${BASE}/l/`,
      `${BASE}/l/a.b`,
      `${BASE}/`,
      `${BASE}/console/reports`,
      `${BASE}/app/report`,
      'https://reports.example/app',
      'https://demo:pw@demo.identlayer.test/app',
      'javascript:alert(1)',
      'mailto:demo@identlayer.invalid',
      'not a url',
    ]) {
      expect(isAllowedEmailLink(url), url).toBe(false)
      expect(() => assertNoTippingOff({ ...linkEmail(url), links: [url] }, ['Demo Realty']), url).toThrow(TippingOffEmailError)
    }
  })

  it('an address the template did not list, in the words or in an href, is refused', () => {
    const good = linkEmail(`${BASE}/l/abc`)
    expect(() => assertNoTippingOff({ ...good, text: `${good.text}\n${BASE}/app` }, ['Demo Realty'])).toThrow(TippingOffEmailError)
    expect(() => assertNoTippingOff({ ...good, text: `${good.text}\nwww.identlayer.test` }, ['Demo Realty'])).toThrow(TippingOffEmailError)
    /* A listed link with more after it is a different address. */
    expect(() => assertNoTippingOff({ ...good, text: good.text.replace(`${BASE}/l/abc`, `${BASE}/l/abc/x`) }, ['Demo Realty'])).toThrow(TippingOffEmailError)
    expect(() => assertNoTippingOff({ ...good, html: good.html.replace('</body>', `<a href="${BASE}/app">Open</a></body>`) }, ['Demo Realty'])).toThrow(TippingOffEmailError)
    expect(() => assertNoTippingOff({ ...good, html: good.html.replace('</body>', '<img src="https://demo.identlayer.test/x.png"></body>') }, ['Demo Realty'])).toThrow(TippingOffEmailError)
    /* Our logo by content id is fine; a period ending a sentence after the address is not part of it. */
    expect(() => assertNoTippingOff({ ...good, html: good.html.replace('</body>', '<img src="cid:logo-abc.png"></body>'), text: `${good.text}\nOpen ${BASE}/l/abc.` }, ['Demo Realty'])).not.toThrow()
  })

  it('words a reader can see in an attribute are read, and no other attribute may carry an address (review of the email pass)', () => {
    const good = linkEmail(`${BASE}/l/abc`)
    const inject = (extra: string) => ({ ...good, html: good.html.replace('</body>', `${extra}</body>`) })
    /* Alternative text and titles are shown to the reader (images blocked, hover, screen readers). */
    for (const extra of ['<img src="cid:logo-abc" alt="Report attached">', `<a href="${BASE}/l/abc" title="On hold">Open</a>`, '<span aria-label="Under investigation">.</span>']) {
      expect(() => assertNoTippingOff(inject(extra), ['Demo Realty']), extra).toThrow(TippingOffEmailError)
    }
    /* Addresses in attributes other than href and src. */
    for (const extra of ['<img src="cid:logo-abc" srcset="https://demo.identlayer.test/x.png 2x">', '<td background="https://demo.identlayer.test/x.png">.</td>', '<div style="background:url(https://demo.identlayer.test/x.png)">.</div>', '<form action="https://demo.identlayer.test/app"></form>']) {
      expect(() => assertNoTippingOff(inject(extra), ['Demo Realty']), extra).toThrow(TippingOffEmailError)
    }
    /* The brokerage's name as the logo's alternative text is a name the reader knows. */
    expect(() => assertNoTippingOff(inject('<img src="cid:logo-abc" alt="Demo Holding Realty">'), ['Demo Realty', 'Demo Holding Realty'])).not.toThrow()
  })

  it('a host is read in capitals too, so a report code in our own host is refused (review of the email pass)', () => {
    for (const host of ['str.identlayer.test', 'demo-fiu.identlayer.test', 'sar.example']) {
      expect(isAllowedEmailLink(`https://${host}/app`), host).toBe(false)
    }
    expect(isAllowedEmailLink('https://demo.identlayer.test/app')).toBe(true)
  })
})

/* Hardening pass, 10 December 2026. */
describe('the end of a listed link', () => {
  const BASE = 'https://demo.identlayer.test'
  const url = `${BASE}/l/abc`
  const email = (text: string) => ({ subject: 'Demo Realty: complete your checks', text, links: [url] })

  it('a listed link followed by text that carries the address on is a different address, and refused', () => {
    for (const after of ['.x', '.example', ',evil', ';x', '!x', "'s", ').x', '..x', '.x/report', '.)x', '$x', '*x']) {
      expect(() => assertNoTippingOff(email(`Open ${url}${after} today`), ['Demo Realty']), after).toThrow(TippingOffEmailError)
    }
    /* In the HTML too, as the button and as words. */
    const { html } = renderEmail({ from: 'Demo Realty', heading: 'Complete your checks', paragraphs: [`Open ${url}.x`], action: { label: 'Start', url }, footer: 'Sent by Demo Realty', accent: null })
    expect(() => assertNoTippingOff({ ...email('Fine'), html }, ['Demo Realty'])).toThrow(TippingOffEmailError)
  })

  it('a bare domain in the words is an address a mail client links, and refused', () => {
    for (const extra of ['See demo-realty.test for more.', 'Write to reports.example.', 'demo.identlayer.co.uk']) {
      expect(() => assertNoTippingOff(email(`Open ${url}\n${extra}`), ['Demo Realty']), extra).toThrow(TippingOffEmailError)
    }
    for (const extra of ['Sent on 12.12.2026.', 'Demo Realty L.L.C. sent this.', 'Unit 12.5 is ready.']) {
      expect(() => assertNoTippingOff(email(`Open ${url}\n${extra}`), ['Demo Realty']), extra).not.toThrow()
    }
  })

  it('punctuation that ends a sentence or a bracket is not part of the address', () => {
    for (const after of ['', '.', '. Then', ',', ', then', ')', ').', ';', '!', '\n', '.\n\nNext line']) {
      expect(() => assertNoTippingOff(email(`Open ${url}${after}`), ['Demo Realty']), JSON.stringify(after)).not.toThrow()
    }
    expect(() => assertNoTippingOff(email(`Open (${url}).`), ['Demo Realty'])).not.toThrow()
  })
})

describe('checkBaseUrl', () => {
  it('takes an http or https origin, with or without a trailing slash', () => {
    for (const [value, origin] of [
      ['https://demo.identlayer.test', 'https://demo.identlayer.test'],
      ['https://demo.identlayer.test/', 'https://demo.identlayer.test'],
      ['http://localhost:3383', 'http://localhost:3383'],
      ['  https://Demo.Identlayer.Test:8443//  ', 'https://demo.identlayer.test:8443'],
    ] as const) {
      expect(checkBaseUrl(value), value).toEqual({ ok: true, origin })
    }
  })

  it('refuses anything that is not an origin, with the reason in plain words', () => {
    const cases: Array<[string, RegExp]> = [
      ['', /not an address/],
      ['demo.identlayer.test', /not an address/],
      ['ftp://demo.identlayer.test', /https:\/\/ or http:\/\//],
      ['javascript:alert(1)', /https:\/\/ or http:\/\//],
      ['https://demo:pw@demo.identlayer.test', /user name or password/],
      ['https://demo.identlayer.test/app', /no path/],
      ['https://demo.identlayer.test/compliance/', /no path/],
      ['https://demo.identlayer.test?x=1', /query/],
      ['https://demo.identlayer.test/?', /query/],
      ['https://demo.identlayer.test#top', /fragment/],
      ['https://demo.identlayer.test/#', /fragment/],
      ['https://reports.identlayer.test', /word no email may carry/],
      ['https://str.identlayer.test', /word no email may carry/],
    ]
    for (const [value, reason] of cases) {
      const checked = checkBaseUrl(value)
      expect(checked.ok, value).toBe(false)
      if (!checked.ok) expect(checked.reason, value).toMatch(reason)
    }
  })

  it('every origin it takes makes links an email may carry', () => {
    for (const value of ['https://demo.identlayer.test/', 'http://localhost:3000', 'https://app.identlayer.test:8443']) {
      const checked = checkBaseUrl(value)
      if (!checked.ok) throw new Error(value)
      for (const path of ['/app', '/console/queue', '/desk/queue', '/developer', '/l/abc', '/invite/abc']) expect(isAllowedEmailLink(`${checked.origin}${path}`), path).toBe(true)
    }
  })
})

describe('names the email check takes out whole', () => {
  it('allows ordinary names, including the words that are ordinary in names', () => {
    for (const name of ['Demo Realty', 'Demo Holding Realty', 'Demo Holdings Ltd', 'Demo Holding & Flag Realty', 'Match Point Demo Residences', 'Demo Realty L.L.C.', 'Demo Tower B', '1204', 'Unit 12.5', 'Demo Hills 2', "Demo O'Neill Homes", 'Demo Marina (Phase II)']) {
      expect(nameRefusal(name), name).toBeNull()
    }
  })

  it('refuses a name holding an address', () => {
    for (const name of ['Demo https://demo.identlayer.test', 'www.demo-realty.test', 'Demo realty.ae', 'demo-realty.co.uk Homes', 'mail demo@demo.test', 'javascript://x']) {
      expect(nameRefusal(name), name).toBe('address')
    }
  })

  it('refuses a name holding a refused word other than the ordinary ones', () => {
    for (const name of ['Demo Report Realty', 'Demo On Hold Tower', 'Demo Hold Homes', 'Flagged Demo Homes', 'Demo STR Properties', 'Demo goAML Homes', 'Demo Suspicious Realty', 'Demo Sanctions Tower', 'Demo Matched Residences', 'Demo Frozen Heights']) {
      expect(nameRefusal(name), name).toBe('word')
    }
  })

  it('a name that could not be saved is not taken out of an email, so its words and addresses are read', () => {
    const text = (name: string) => ({ subject: `${name}: your update`, text: `${name} has an update for you.` })
    expect(() => assertNoTippingOff(text('Demo Holding Realty'), ['Demo Holding Realty'])).not.toThrow()
    for (const name of ['Demo STR Filing Realty', 'Demo On Hold Tower', 'Demo https://demo.identlayer.test/report', 'Demo www.reports.test']) {
      expect(() => assertNoTippingOff(text(name), [name]), name).toThrow(TippingOffEmailError)
    }
  })
})

describe('report codes written in the plural (hardening review)', () => {
  it('reads "STRs", "SARs" and the other codes with an s as the code, in a name and in any email', () => {
    for (const words of ['Two STRs this week', 'SARs', 'Demo DPMSRs Court', 'HRCAs and HRCs']) {
      expect(tippingOffWords(words), words).not.toEqual([])
    }
    expect(nameRefusal('Demo SARs Court')).toBe('word')
    expect(nameRefusal('Demo STRs Tower')).toBe('word')
    expect(() => assertNoTippingOff({ subject: 'Demo Realty', text: 'Demo STRs Tower, unit 5' }, ['Demo STRs Tower'])).toThrow(TippingOffEmailError)
    /* Ordinary words that hold the letters are untouched. */
    for (const words of ['Demo Stars Court', 'Demo Strand', 'Demo Sarsaparilla', 'Demo Rears']) expect(tippingOffWords(words), words).toEqual([])
  })
})
