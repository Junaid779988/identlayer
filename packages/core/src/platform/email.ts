/**
 * Email: one layout for every message the platform sends, as HTML and as
 * plain text, and the sweep that keeps tipping-off words out of every email.
 *
 * The HTML uses the design tokens (packages/ui/tokens.css). Email clients do
 * not read CSS variables, so the few values used are copied into
 * EMAIL_TOKENS below; a test fails if they drift from tokens.css. The
 * brokerage's accent colour (organisations.branding.accentColour, the same
 * value the buyer link page uses) colours the top rule and the button, and
 * only when white text on it still meets WCAG 2.2 AA (4.5:1); otherwise the
 * brand action colour stands in. The brokerage's logo, when it has one,
 * stands at the top in place of its name, as an inline image (`cid:`), the
 * name kept as its text alternative and as the plain text part's first line.
 *
 * Copy is never written here: the caller passes the words, from
 * apps/compliance/src/messages/en/email.json.
 */

import { decodePunycode, wordCheckReadings } from './word-normalise'

/** Values from packages/ui/tokens.css. Checked against the file by email.test.ts. */
export const EMAIL_TOKENS = {
  canvas: '#ffffff',
  mist: '#f5f7fa',
  line: '#e6e9ef',
  ink: '#15203a',
  ink2: '#56607a',
  action: '#2e48d6',
  actionText: '#ffffff',
  link: '#2238b8',
  fontSans: '"Readex Pro", "IBM Plex Sans", system-ui, sans-serif',
  textBody: '16px',
  textLabel: '14px',
  textCaption: '12px',
  textCard: '20px',
} as const

/** Which token each EMAIL_TOKENS colour copies, for the drift test. */
export const EMAIL_TOKEN_SOURCES: Record<string, string> = {
  canvas: '--canvas',
  mist: '--mist',
  line: '--line',
  ink: '--ink',
  ink2: '--ink-2',
  action: '--cobalt-600',
  actionText: '--action-text',
  link: '--cobalt-700',
  textBody: '--text-body',
  textLabel: '--text-label',
  textCaption: '--text-caption',
  textCard: '--text-card',
}

function channel(value: number): number {
  const v = value / 255
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16)
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}

/** WCAG 2.2 contrast ratio of two `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** The brokerage accent when it is a `#rrggbb` colour white text can sit on at 4.5:1, else the brand action colour. */
export function emailAccent(accent: string | null | undefined): string {
  if (typeof accent !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(accent)) return EMAIL_TOKENS.action
  const lower = accent.toLowerCase()
  return contrastRatio(lower, EMAIL_TOKENS.actionText) >= 4.5 ? lower : EMAIL_TOKENS.action
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export interface EmailContent {
  /** The organisation the email comes from, shown at the top. */
  from: string
  heading: string
  /** Paragraphs of plain text. */
  paragraphs: string[]
  /** Short lines shown as a list, for example one per deal. */
  items?: string[]
  action?: { label: string; url: string }
  /** The small print at the foot. */
  footer: string
  accent?: string | null
  /**
   * The brokerage's logo, sent with the message as an inline image and
   * referenced by `cid:` (emailLogoTag). When absent or unusable the
   * organisation's name stands at the top in text, as before.
   */
  logo?: EmailLogoRef | null
}

/** A logo carried inside the email: its content id and its size in pixels as stored. */
export interface EmailLogoRef {
  contentId: string
  width: number
  height: number
}

/** The tallest and widest a logo is drawn at the top of an email, in CSS pixels. The link page draws it 40 high and at most 200 wide. */
export const EMAIL_LOGO_MAX_HEIGHT = 40
export const EMAIL_LOGO_MAX_WIDTH = 200

/** A content id we write ourselves: letters, digits, dot, dash and underscore only, so it can sit in `src="cid:..."` unescaped and unchanged. */
const CONTENT_ID = /^[A-Za-z0-9._-]{1,64}$/

/**
 * The size a logo is drawn at: scaled down, never up, to fit 40 high and
 * 200 wide, keeping its shape. Null when the size is not usable, and the
 * caller falls back to the name in text.
 */
export function emailLogoSize(width: number, height: number): { width: number; height: number } | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
  const scale = Math.min(1, EMAIL_LOGO_MAX_HEIGHT / height, EMAIL_LOGO_MAX_WIDTH / width)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** The `<img>` for a logo, with the organisation's name as its text alternative, or null when the logo cannot be used. */
function emailLogoTag(logo: EmailLogoRef | null | undefined, from: string): string | null {
  if (logo === null || logo === undefined || !CONTENT_ID.test(logo.contentId)) return null
  const size = emailLogoSize(logo.width, logo.height)
  if (size === null) return null
  return `<p style="margin:0 0 16px 0;"><img src="cid:${logo.contentId}" alt="${escapeHtml(from)}" width="${size.width}" height="${size.height}" style="display:block;border:0;outline:none;width:${size.width}px;height:${size.height}px;"></p>`
}

export interface RenderedEmail {
  html: string
  text: string
}

/** Only http and https addresses become links. Anything else is left out of both parts. */
function safeUrl(url: string): string | null {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null
  } catch {
    return null
  }
}

/** The HTML and plain text parts of one email. Every caller-given string is escaped. */
export function renderEmail(content: EmailContent): RenderedEmail {
  const t = EMAIL_TOKENS
  const accent = emailAccent(content.accent)
  const url = content.action ? safeUrl(content.action.url) : null
  const p = (text: string) => `<p style="margin:0 0 16px 0;font-size:${t.textBody};line-height:1.5;color:${t.ink2};">${escapeHtml(text)}</p>`
  const items =
    content.items && content.items.length > 0
      ? `<ul style="margin:0 0 16px 0;padding:0 0 0 24px;font-size:${t.textBody};line-height:1.5;color:${t.ink};">${content.items.map((item) => `<li style="margin:0 0 8px 0;">${escapeHtml(item)}</li>`).join('')}</ul>`
      : ''
  const button =
    content.action && url
      ? `<p style="margin:24px 0;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:${accent};color:${t.actionText};font-size:${t.textBody};font-weight:600;text-decoration:none;">${escapeHtml(content.action.label)}</a></p>`
      : ''
  const html = [
    '<!DOCTYPE html>',
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(content.heading)}</title></head>`,
    `<body style="margin:0;padding:0;background:${t.mist};font-family:${t.fontSans};">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${t.mist};"><tr><td align="center" style="padding:32px 16px;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${t.canvas};border:1px solid ${t.line};border-top:4px solid ${accent};border-radius:12px;">`,
    `<tr><td style="padding:28px;">`,
    /* The brokerage's logo when there is one (its name is the image's alternative text), else its name. */
    emailLogoTag(content.logo, content.from) ?? `<p style="margin:0 0 16px 0;font-size:${t.textLabel};font-weight:600;color:${t.ink};">${escapeHtml(content.from)}</p>`,
    `<h1 style="margin:0 0 16px 0;font-size:${t.textCard};line-height:1.3;font-weight:600;color:${t.ink};">${escapeHtml(content.heading)}</h1>`,
    ...content.paragraphs.map(p),
    items,
    button,
    `<p style="margin:24px 0 0 0;padding-top:16px;border-top:1px solid ${t.line};font-size:${t.textCaption};line-height:1.5;color:${t.ink2};">${escapeHtml(content.footer)}</p>`,
    '</td></tr></table></td></tr></table></body></html>',
  ].join('')
  const text = [
    content.from,
    '',
    content.heading,
    '',
    ...content.paragraphs.flatMap((line) => [line, '']),
    ...(content.items && content.items.length > 0 ? [...content.items.map((item) => `- ${item}`), ''] : []),
    ...(content.action && url ? [`${content.action.label}: ${url}`, ''] : []),
    content.footer,
  ].join('\n')
  return { html, text }
}

/* No tipping off ------------------------------------------------------------- */

/**
 * Words no email may carry, to anyone: an email leaves the platform and can
 * be forwarded, so even an officer's reminder names no report, filing,
 * suspicion, hold or investigation (CLAUDE.md rule 3; DG-243 on freezing
 * "without prior notice"). Report type codes are matched in capitals only.
 */
const TIPPING_OFF_EMAIL_WORDS: readonly RegExp[] = [
  /\breport(s|ed|ing)?\b/i,
  /\bfil(ed|ing)\b/i,
  /\bsuspicio(n|us)\w*/i,
  /\bgo\s?aml\b/i,
  /\bfinancial intelligence\b/i,
  /\bFIU\b/,
  /* A code in the plural too ("STRs", "SARs"; hardening review): it names reports as plainly. */
  /\b(?:STR|SAR|REAR|DPMSR|HRCA?|CNMR|PNMR|AIFT?|RFIT?)s?\b/,
  /\bon hold\b/i,
  /\bhold(s|ing)?\b/i,
  /\blegal hold\b/i,
  /\binvestigat\w*/i,
  /\bfreez\w*/i,
  /\bfrozen\b/i,
  /\bsanction\w*/i,
  /\bmatch(es|ed)?\b/i,
  /\bflag(ged|s)?\b/i,
  /\bmoney laundering\b/i,
  /\bterroris\w*/i,
  /\bpolice\b/i,
  /\bcomplian\w* concern\b/i,
]

/**
 * The tipping-off words found in a text, empty when it is clean. The text is
 * read as written and as a reader sees it (normaliseForWordCheck: Unicode
 * NFKC, no combining marks or zero-width characters, look-alike letters read
 * as Latin, split single letters joined, punycode decoded; words pass), so a
 * disguised word is found and every word found before is still found.
 */
export function tippingOffWords(text: string): string[] {
  return wordsAsWritten(text, wordCheckReadings(text))
}

/** The refused words in any of the texts: the text as written, and each reading of it (wordCheckReadings). */
function wordsAsWritten(text: string, readings: readonly string[]): string[] {
  const found: string[] = []
  for (const pattern of TIPPING_OFF_EMAIL_WORDS) {
    let match = pattern.exec(text)
    for (const reading of readings) if (match === null && reading !== text) match = pattern.exec(reading)
    if (match) found.push(match[0])
  }
  return found
}

/** Thrown before any email that carries a tipping-off word is handed to a provider. */
export class TippingOffEmailError extends Error {
  constructor() {
    super('An email was stopped because its words could give a report away')
    this.name = 'TippingOffEmailError'
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Removes each whole occurrence of a name (as written, and as escaped in HTML), never a part of a longer word. */
function withoutNames(text: string, names: readonly string[]): string {
  let out = text
  const forms = [...new Set(names.map((name) => name.trim()).filter((name) => name !== '').flatMap((name) => [name, escapeHtml(name)]))].sort((a, b) => b.length - a.length)
  for (const form of forms) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(form)}(?![\\p{L}\\p{N}])`, 'gu'), ' ')
  return out
}

/**
 * The only addresses an email may link to: our own paths, each written
 * whole, with the random token of a party link or a team invitation as one
 * base64url segment (links.ts: 32 random bytes, 43 characters; tests use
 * shorter ones). Every link a template puts in an email must be listed with
 * it (`links`) and match one of these; nothing else may appear as an address
 * or an `href`. The fixed parts here carry no tipping-off word (email.test.ts).
 */
export const EMAIL_LINK_PATHS: readonly RegExp[] = [
  /* The party link (apps/compliance usecases/_links.ts partyLinkUrl). */
  /^\/l\/[A-Za-z0-9_-]{1,128}$/,
  /* A team invitation (usecases/invitations.ts). */
  /^\/invite\/[A-Za-z0-9_-]{1,128}$/,
  /* The agent update, the officer reminder (console or desk), the developer notice. */
  /^\/app$/,
  /^\/console\/queue$/,
  /^\/desk\/queue$/,
  /^\/developer$/,
]

/** True when an address is one an email may carry: http or https, no user, query or fragment, a host with no tipping-off word, and one of EMAIL_LINK_PATHS. */
export function isAllowedEmailLink(link: string): boolean {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') return false
  /* The host is ours (IDENTLAYER_BASE_URL) but is still read: a host such as "reports.example" would put the word in front of the reader. */
  /* Read in capitals too: the URL parser writes a host in small letters, and report codes are matched in capitals only ("str.example" names an STR). */
  /* A punycode label ("xn--...") is decoded first, so its words are read in the letters a browser shows (RFC 3492; words pass). */
  const host = url.hostname
    .split('.')
    .map((label) => (/^xn--/i.test(label) ? (decodePunycode(label.slice(4)) ?? label) : label))
    .join(' ')
    .replace(/-/g, ' ')
  if (tippingOffWords(`${host} ${host.toUpperCase()}`).length > 0) return false
  return EMAIL_LINK_PATHS.some((path) => path.test(url.pathname))
}

/**
 * The public address of the app (IDENTLAYER_BASE_URL), checked before it is
 * used (hardening pass). Every link an email carries is built on it and must
 * pass isAllowedEmailLink, so it must be an http or https origin: no user,
 * no path, no query, no fragment, and a host with no refused word. A base
 * with a path ("https://example.test/app") would make every listed link
 * fail and stop every email that has one. Trailing slashes are dropped, as
 * the app always did. Returns the origin, or the reason in plain words.
 */
export function checkBaseUrl(value: string): { ok: true; origin: string } | { ok: false; reason: string } {
  const trimmed = value.trim().replace(/\/+$/, '')
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return { ok: false, reason: 'it is not an address' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, reason: 'it must start with https:// or http://' }
  if (url.username !== '' || url.password !== '') return { ok: false, reason: 'it must not hold a user name or password' }
  /* The parser drops an empty "?" or "#", so they are looked for in the text too. */
  if (url.search !== '' || trimmed.includes('?')) return { ok: false, reason: 'it must not have a query (?)' }
  if (url.hash !== '' || trimmed.includes('#')) return { ok: false, reason: 'it must not have a fragment (#)' }
  if (url.pathname !== '/') return { ok: false, reason: `it must be an origin with no path, and "${url.pathname}" is a path` }
  if (!isAllowedEmailLink(`${url.origin}/app`)) return { ok: false, reason: 'its host holds a word no email may carry, so every email with a link would be stopped' }
  return { ok: true, origin: url.origin }
}

/**
 * Words of the refused list that are ordinary in the name of a company, a
 * community or a building and say nothing on their own: "Demo Holding
 * Realty", "Flag Tower", "Match Point Residences". Every other refused word
 * ("On hold", "Flagged", "Report", a report code) is refused in a name.
 */
const ORDINARY_IN_NAMES = /\b(?:holding|flag|match)\b/giu

/** A domain written bare, such as "example.ae" or "demo-realty.co.uk": a mail client links it. */
const BARE_DOMAIN = /(?<![\p{L}\p{N}.-])[\p{L}\p{N}-]{2,}(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}(?![\p{L}\p{N}])/u

/** An address in a name: a scheme, "www.", an email address, or a bare domain. */
const ADDRESS_IN_NAME: readonly RegExp[] = [/[a-z][a-z0-9+.-]*:\/\//i, /\bwww\./i, /[^\s@]+@[^\s@]+\.[^\s@]+/u, BARE_DOMAIN]

/**
 * Why a name the email check takes out whole (assertNoTippingOff's `names`:
 * a brokerage, a developer, a deal's community and unit) may not be saved,
 * or null when it may (hardening pass). A name holding an address, or a
 * refused word other than the ordinary ones above, would be repeated to the
 * reader unread. The use-cases refuse such a name where it is saved, and
 * assertNoTippingOff does not take out a name that fails here, so one saved
 * before this check, or by another path, is read like every other word.
 */
export function nameRefusal(name: string): 'address' | 'word' | null {
  if (ADDRESS_IN_NAME.some((pattern) => pattern.test(name))) return 'address'
  /* Read as a reader sees it before the ordinary words are taken out, so "H0lding" is still the ordinary "Holding" and "H0ld" is refused (words pass). */
  if (wordsAsWritten(name.replace(ORDINARY_IN_NAMES, ' '), wordCheckReadings(name).map((reading) => reading.replace(ORDINARY_IN_NAMES, ' '))).length > 0) return 'word'
  return null
}

/**
 * What would carry an address on past the end of a listed link: then it is a
 * longer, unlisted address and is not taken out, so the address check refuses
 * the email. A character of an address straight after the link, or
 * punctuation that an address may hold (RFC 3986: `.`, `!`, `$`, `'`, `(`,
 * `)`, `*`, `,`, `;`) followed straight away by such a character: "<link>.x"
 * and "<link>,evil" are other addresses a mail client links whole (hardening
 * pass). Punctuation followed by a space, a tag or the end, as in a sentence
 * ending "<link>.", is not part of the address.
 */
const URL_CONTINUES = "(?![A-Za-z0-9_\\-/?#%&=~+@:]|[.!$'()*,;]+[A-Za-z0-9_\\-/?#%&=~+@:])"

/** A link as given and as the URL parser writes it (renderEmail writes the parser's form). */
function linkForms(link: string): string[] {
  try {
    return [link, new URL(link).toString()]
  } catch {
    return [link]
  }
}

/** Takes each listed link out whole (as given, as the URL parser writes it, and escaped in HTML), so its random token is never read as words. */
function withoutLinks(text: string, links: readonly string[]): string {
  const forms = new Set<string>(links.flatMap(linkForms))
  let out = text
  const sorted = [...forms].flatMap((form) => [form, escapeHtml(form)]).sort((a, b) => b.length - a.length)
  for (const form of sorted) out = out.replace(new RegExp(`${escapeRegExp(form)}${URL_CONTINUES}`, 'g'), ' ')
  return out
}

/** Attributes whose value a reader sees or hears: alternative text when images are off, a title on hover, what a screen reader says. */
const SHOWN_ATTRIBUTES = new Set(['alt', 'title', 'aria-label', 'aria-description', 'aria-roledescription', 'placeholder', 'value', 'label', 'summary'])

/** Undoes escapeHtml, for reading an attribute value back. */
function unescapeHtml(text: string): string {
  return text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

/**
 * Throws TippingOffEmailError when any part of the email carries a
 * tipping-off word. Called on every send.
 *
 * `names` are names the reader already knows and the template only repeats:
 * the brokerage, the developer, a deal's community and unit. A brokerage
 * called "Demo Holding Realty" is not a hold. They are taken out whole before
 * the check; every other word, the template's own copy included, is checked.
 *
 * `parts.links` are the addresses the template put in the email (its button,
 * and the same address in the plain text). Each must pass isAllowedEmailLink,
 * and is then taken out whole before the words are read, so the random token
 * in a party link or an invitation can never stop an email, whatever letters
 * it happens to hold. Any other address in the words, and any `href` or
 * `src` in the HTML that is not a listed link or our logo's `cid:`, refuses
 * the email: a template cannot carry a word in an address either.
 */
export function assertNoTippingOff(parts: { subject: string; text: string; html?: string; links?: readonly string[] }, names: readonly string[] = []): void {
  const links = parts.links ?? []
  if (!links.every(isAllowedEmailLink)) throw new TippingOffEmailError()
  const rawHtml = parts.html ?? ''
  /*
   * Every attribute in every tag. An href or src must be a listed link or our
   * logo's `cid:`. Any other attribute that holds an address (srcset,
   * background, action, a CSS url()) refuses the email. The values of the
   * attributes a reader is shown or read aloud (SHOWN_ATTRIBUTES) are read as
   * words with the text; markup such as a data- attribute is not.
   */
  const attributeWords: string[] = []
  for (const tag of rawHtml.matchAll(/<[^>]*>/g)) {
    for (const match of tag[0].matchAll(/\s([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      const name = (match[1] ?? '').toLowerCase()
      const value = unescapeHtml(match[2] ?? match[3] ?? match[4] ?? '')
      if (name === 'href' || name === 'src') {
        const listed = links.some((link) => linkForms(link).includes(value))
        if (!listed && !/^cid:[A-Za-z0-9._-]{1,64}$/.test(value)) throw new TippingOffEmailError()
      } else if (/(?:[a-z][a-z0-9+.-]*:\/\/|\/\/|www\.|url\s*\()/i.test(value)) {
        throw new TippingOffEmailError()
      } else if (SHOWN_ATTRIBUTES.has(name)) {
        attributeWords.push(value)
      }
    }
  }
  /* Only a name that could be saved today is taken out: one holding an address or a refused word is read (nameRefusal). */
  const known = names.filter((name) => nameRefusal(name) === null)
  const read = (text: string) => withoutNames(withoutLinks(text, links), known)
  const words = `${read(parts.subject)}\n${read(parts.text)}\n${read(rawHtml.replace(/<[^>]*>/g, ' '))}\n${read(attributeWords.join('\n'))}`
  /* An address the template did not list is refused, whatever its words: a scheme, "www.", or a bare domain a mail client links ("example.ae"; hardening pass). */
  if (/\b(?:https?:\/\/|www\.)/i.test(words) || BARE_DOMAIN.test(words)) throw new TippingOffEmailError()
  if (tippingOffWords(words).length > 0) throw new TippingOffEmailError()
}
