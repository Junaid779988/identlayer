/**
 * The walkthrough request (/contact): its fields, its limits and the one
 * check both the browser and the server run. Pure, so it is tested without
 * Next. The words for each problem live in marketing.json (contact.form.errors);
 * this module returns codes only.
 */

export const LICENCES = ['mainland', 'free_zone', 'difc', 'adgm', 'not_sure'] as const
export type Licence = (typeof LICENCES)[number]

export const LIMITS = { name: 120, email: 254, organisation: 160, topics: 1000, deals: 100000 } as const

export type WalkthroughField = 'name' | 'email' | 'organisation' | 'licence' | 'deals' | 'topics'
export type WalkthroughProblem = 'missing' | 'format' | 'long'

export type WalkthroughRequest = {
  name: string
  email: string
  organisation: string
  licence: Licence
  /** A whole number of deals a month, or null when left empty. */
  deals: number | null
  topics: string
}

export type WalkthroughCheck =
  | { ok: true; request: WalkthroughRequest }
  | { ok: false; problems: Partial<Record<WalkthroughField, WalkthroughProblem>> }

/* One @, something on each side, a dot in the domain, no spaces. Deliverability is the reply's job. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const clean = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')

export function checkWalkthrough(input: Record<string, unknown>): WalkthroughCheck {
  const problems: Partial<Record<WalkthroughField, WalkthroughProblem>> = {}
  const name = clean(input['name'])
  const email = clean(input['email']).toLowerCase()
  const organisation = clean(input['organisation'])
  const licence = clean(input['licence'])
  const dealsText = clean(input['deals']).replace(/,/g, '')
  /* Line breaks are kept in the note; only the ends are trimmed. */
  const topics = typeof input['topics'] === 'string' ? input['topics'].trim() : ''

  if (name === '') problems.name = 'missing'
  else if (name.length > LIMITS.name) problems.name = 'long'

  if (email === '') problems.email = 'missing'
  else if (email.length > LIMITS.email || !EMAIL.test(email)) problems.email = 'format'

  if (organisation === '') problems.organisation = 'missing'
  else if (organisation.length > LIMITS.organisation) problems.organisation = 'long'

  if (!(LICENCES as readonly string[]).includes(licence)) problems.licence = 'missing'

  let deals: number | null = null
  if (dealsText !== '') {
    if (!/^\d+$/.test(dealsText) || Number(dealsText) > LIMITS.deals) problems.deals = 'format'
    else deals = Number(dealsText)
  }

  if (topics.length > LIMITS.topics) problems.topics = 'long'

  if (Object.keys(problems).length > 0) return { ok: false, problems }
  return { ok: true, request: { name, email, organisation, licence: licence as Licence, deals, topics } }
}

/** The order the fields appear in, so the first problem gets the focus. */
export const FIELD_ORDER: readonly WalkthroughField[] = ['name', 'email', 'organisation', 'licence', 'deals', 'topics']

export type WalkthroughState =
  | { status: 'idle' }
  | { status: 'invalid'; problems: Partial<Record<WalkthroughField, WalkthroughProblem>>; values: Record<string, string> }
  /** `limited`: over the walkthrough door's rate limit; nothing was checked or sent. */
  | { status: 'closed' | 'failed' | 'limited'; values: Record<string, string> }
  | { status: 'sent' }
