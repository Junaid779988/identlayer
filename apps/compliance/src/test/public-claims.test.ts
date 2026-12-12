/**
 * Film pass (11 December 2026): the claims gate on every public surface.
 *
 * The marketing gate (`src/components/marketing/guides/screening-claim.test.ts`)
 * reads the marketing message file and the two marketing source folders. The
 * other pages a person without a staff account reads were never held to it:
 * the party link (`/l/[token]`, with the identity reuse step it can show),
 * the public file check (`/f/[fileNumber]`), sign-in, sign-up and invitations,
 * and setup (`/onboarding`), which a new firm's owner reads before anything
 * else. Two claims were found and rewritten: the link's footer said "Verified
 * with identlayer" on every screen, before and whatever the identity step did
 * (no identity check runs today: Sumsub is not connected, question 132), and
 * the sign-in aside said "Buyers prove who they are from a link on their
 * phone".
 *
 * The same rule as the marketing gate (`claimsToday`, `src/test/claims-gate.ts`):
 * no string may say, in the present tense, that a name is screened or a person
 * or company verified or identified, unless it says in the same string that it
 * is a demo or that the check does not run, or it is on an allowlist below
 * with its reason, still written and still needing its place.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import auth from '@/messages/en/auth.json'
import billing from '@/messages/en/billing.json'
import common from '@/messages/en/common.json'
import consoleMessages from '@/messages/en/console.json'
import email from '@/messages/en/email.json'
import files from '@/messages/en/files.json'
import link from '@/messages/en/link.json'
import onboarding from '@/messages/en/onboarding.json'
import reuse from '@/messages/en/reuse.json'
import system from '@/messages/en/system.json'
import { claimsToday, leaves, literalsOf, reachableSources, SRC, type Literal } from '@/test/claims-gate'

/**
 * The message trees the public surfaces read, by the file they come from.
 * Left out, each with its reason: `files` but its `public` part (the rest is
 * the staff and developer buyer file screens; `/f` reads `files.public` only),
 * `reuse.officer` (the officer's console list of reused identities), `console`
 * but its `source` part (setup's officer step prints a rule's sources with it;
 * the rest is the staff console), and the emails to staff (`email.agentUpdate`,
 * `email.officerReminder`, `email.walkthrough`, `email.developerFileShared`).
 */
const MESSAGES: Record<string, unknown> = {
  link,
  auth,
  onboarding,
  system,
  'files.public': files.public,
  reuse: Object.fromEntries(Object.entries(reuse).filter(([key]) => key !== 'officer')),
  common,
  billing,
  'console.source': consoleMessages.source,
  'email.common': email.common,
  'email.partyLink': email.partyLink,
  'email.memberInvite': email.memberInvite,
}

const ALL = new Map<string, string>(Object.entries(MESSAGES).flatMap(([file, tree]) => leaves(tree).map(([key, value]) => [`${file}.${key}`, value] as const)))

const REUSE =
  'The identity reuse step on the party link (`ReuseStep.tsx`). It is shown only when the record holds a passed identity check for this same person (`reuseOfferForLink.ts`), so it states what the record holds; while the check is simulated the step says "Simulated check" beside it (`reuse.offer.simulated`), and with Sumsub not connected no real check can pass to reach it.'

/** Message keys whose words would be a claim alone, with the reason each is true where it is shown. */
const ALLOWED: Record<string, string> = {
  'reuse.offer.title': REUSE,
  'reuse.offer.body': REUSE,
  'reuse.offer.use': REUSE,
  'reuse.consent.title': REUSE,
  'reuse.consent.what': REUSE,
  'reuse.consent.agree': REUSE,
  'reuse.done.body': REUSE,
  'reuse.shared.body': REUSE,
  'reuse.shared.confirm': REUSE,
  'reuse.shared.stoppedBody': REUSE,
  'system.status.eventChainsOk': 'The status page\'s result of checking each organisation\'s hash-chained event log; "verifies" is about the record\'s fingerprints, not a person or a name.',
}

/** The source folders of the public surfaces: their pages and the components only they render. */
const ROOTS = ['app/l', 'components/link', 'components/reuse', 'app/f', 'components/files', 'app/(auth)', 'components/account', 'app/onboarding'] as const

/*
 * Leftovers pass (11 December 2026): every other page a person without a staff account can open, and every file the
 * public pages import from elsewhere. The status page (`/status`), the page for an address that cannot be read, the
 * shared social image (`/og`), the root not-found and error pages and the root layout were not read, nor any
 * component a public page renders from outside these folders (`components/shell`, `components/console` parts,
 * `src/lib`). The marketing site and /design are left out here: each has its own gate and allowlist
 * (`screening-claim.test.ts`, `design-claims.test.ts`).
 */
const PUBLIC_PAGES = ['app/auth', 'app/status', 'components/status', 'app/address-not-readable', 'app/og', 'app/not-found.tsx', 'app/error.tsx', 'app/global-error.tsx', 'app/layout.tsx'] as const

const READ = reachableSources([...ROOTS, ...PUBLIC_PAGES], ['components/marketing', 'app/(marketing)', 'design-demo', 'app/design'])

const LITERALS: Literal[] = READ.flatMap(literalsOf)

/** Words in a component that would be a claim alone, keyed `file: text`, each with its reason. */
const ALLOWED_LITERALS: Record<string, string> = {
  /* Copy pass (11 December 2026): read since the scan reads a single lower-case word that would be a claim alone. */
  'components/files/VerifyForm.tsx: verified':
    'The file check\'s answer state passed to `Answer` as a code (`state="verified"`, shown as data-state), not words: it says the buyer file\'s fingerprint matched what the brokerage issued, and the words shown are `files.public.verifiedTitle` and `files.public.verified`.',
}

const literalKey = (literal: Literal) => `${literal.file}: ${literal.text}`

describe('screening and verification claims on the public surfaces', () => {
  it('reads every public surface\'s messages', () => {
    for (const prefix of ['link.', 'auth.', 'onboarding.', 'system.signIn', 'system.signUp', 'system.onboardingError', 'files.public.', 'reuse.offer.']) {
      expect([...ALL.keys()].some((key) => key.startsWith(prefix)), prefix).toBe(true)
    }
    expect([...ALL.keys()].some((key) => key.startsWith('reuse.officer.'))).toBe(false)
    expect(ALL.size).toBeGreaterThan(500)
  })

  /*
   * Review of the film pass: the gate read the namespaces it was told to, not the ones the surfaces ask for.
   * Setup reads `billing` (plan names) and `console` (a rule's sources), the link and the file check read `common`, and
   * the party link and invitation emails (`email`) are the first thing a buyer or a new member reads, so a claim
   * written there passed. Every namespace a public surface's code asks for is now read, whole or in the part it
   * uses, or left out here with its reason.
   */
  it('reads every message namespace the public surfaces\' code asks for, and the emails that lead to them', () => {
    const asked = new Set(READ.flatMap((file) => [...fs.readFileSync(file, 'utf8').matchAll(/(?:useTranslations|getTranslations)\(\s*'([a-zA-Z]+)/g)].map((match) => match[1] ?? '')))
    for (const namespace of asked) expect(Object.keys(MESSAGES).some((file) => file === namespace || file.startsWith(`${namespace}.`)), namespace).toBe(true)
    for (const part of ['email.common', 'email.partyLink', 'email.memberInvite']) expect(Object.keys(MESSAGES), part).toContain(part)
  })

  it('no message claims that screening or verification happens today, unless it is allowed with a reason', () => {
    const found = [...ALL].filter(([key, value]) => claimsToday(value) && ALLOWED[key] === undefined).map(([key, value]) => `${key}: ${value}`)
    expect(found).toEqual([])
  })

  it('every allowed key exists, still needs its place on the list, and gives a reason', () => {
    for (const [key, reason] of Object.entries(ALLOWED)) {
      const value = ALL.get(key)
      expect(value, `${key} is gone`).toBeTypeOf('string')
      expect(claimsToday(value ?? ''), `${key} no longer needs to be allowed`).toBe(true)
      expect(reason.length, key).toBeGreaterThan(20)
    }
  })

  it('the reuse step labels a simulated check, which is what keeps its words true in local mode', () => {
    expect(reuse.offer.simulated).toMatch(/simulated/i)
    const step = fs.readFileSync(path.join(SRC, 'components/reuse/ReuseStep.tsx'), 'utf8')
    expect(step).toContain('copy.offer.simulated')
  })

  it('reads the pages and components of every public surface', () => {
    const read = new Set(LITERALS.map((literal) => literal.file))
    for (const root of ROOTS) expect([...read].some((file) => file.startsWith(`${root}/`)), root).toBe(true)
    expect(LITERALS.length).toBeGreaterThan(200)
  })

  it('reads every public page and the files the public pages import from other folders', () => {
    const read = new Set(LITERALS.map((literal) => literal.file))
    for (const page of ['app/status/page.tsx', 'app/address-not-readable/page.tsx', 'app/not-found.tsx', 'app/error.tsx']) expect(READ.map((file) => path.relative(SRC, file).split(path.sep).join('/')), page).toContain(page)
    const outside = [...read].filter((file) => !ROOTS.some((root) => file.startsWith(`${root}/`)) && !PUBLIC_PAGES.some((page) => file === page || file.startsWith(`${page}/`)))
    expect(outside.length).toBeGreaterThan(5)
    expect(outside.some((file) => file.startsWith('components/shell/'))).toBe(true)
    for (const file of read) expect(file.startsWith('server/') || file.startsWith('components/marketing/') || file.startsWith('design-demo/'), file).toBe(false)
  })

  it('no component on a public surface writes a screening or verification claim, unless it is allowed with a reason', () => {
    const found = LITERALS.filter((literal) => claimsToday(literal.text) && ALLOWED_LITERALS[literalKey(literal)] === undefined).map((literal) => `${literal.file}:${literal.line}: ${literal.text}`)
    expect(found).toEqual([])
  })

  it('every allowed literal is still written and still needs its place, with a reason', () => {
    const written = new Set(LITERALS.map(literalKey))
    for (const [key, reason] of Object.entries(ALLOWED_LITERALS)) {
      expect(written.has(key), `${key} is no longer written`).toBe(true)
      expect(claimsToday(key.slice(key.indexOf(': ') + 2)), `${key} no longer needs to be allowed`).toBe(true)
      expect(reason.length, key).toBeGreaterThan(20)
    }
  })

  it('the gate catches the words this pass replaced', () => {
    for (const old of ['Verified with', 'Verified with identlayer', 'Buyers prove who they are from a link on their phone']) expect(claimsToday(old), old).toBe(true)
    expect(link.shell.footer).not.toMatch(/verif/i)
    expect(auth.aside.points.one).not.toMatch(/prove who they are/i)
  })
})
