/**
 * The refusal names a real place (parity pass, 11 December 2026). When the
 * identity provider cannot be sent a company's country, the link holder and
 * staff are told the screen where it is corrected, on each surface. This
 * holds the words to the screens: each named route has a page, and that page
 * offers the country edit (an action that calls recordPartyCountry, the
 * countries pass's use case).
 *
 * The countries pass builds the edit screens in parallel with this one. Until
 * some page action calls recordPartyCountry, the "offers the edit" test is
 * skipped and says so; from then on it requires the edit on all four.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { COMPANY_DETAILS_SCREEN, COMPANY_DETAILS_SURFACES, companyDetailsMissingForLink, companyDetailsMissingForStaff, companyDetailsSurface } from './company-details-place'
import link from '../messages/en/link.json'
import { WORDS } from './usecases/_words'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const APP = path.join(SRC, 'app')

/** The words the link page must never show (e2e/link.spec.ts, OFFICER_WORDS). */
const OFFICER_WORDS = /sanction|screening|possible match|partial match|risk rating|high risk|officer|cleared|declined|with compliance/i

describe('the words name the screen', () => {
  for (const surface of COMPANY_DETAILS_SURFACES) {
    it(`${surface}: staff are pointed to a screen, not "the party's record"`, () => {
      const staff = companyDetailsMissingForStaff(surface)
      expect(staff).toContain(WORDS.identity.companyDetailsScreen[surface])
      expect(staff).not.toMatch(/\{screen\}|party's record|company's details/)
      expect(staff).not.toContain(String.fromCharCode(0x2014))
    })
  }

  it('the link holder is pointed to the countries form on the identity screen, by its own title, with no officer word', () => {
    const words = companyDetailsMissingForLink()
    expect(words).toContain(`"${link.identity.countries.titleCompany}"`)
    expect(words).not.toMatch(/\{section\}|company's details/)
    expect(words).not.toContain(String.fromCharCode(0x2014))
    expect(words).not.toMatch(OFFICER_WORDS)
    /* The form is on the identity screen for every party the refusal can reach (CountriesForm in IdentityScreen.tsx). */
    const screen = fs.readFileSync(path.join(SRC, 'components', 'link', 'IdentityScreen.tsx'), 'utf8')
    expect(screen).toMatch(/<CountriesForm\b/)
    const form = fs.readFileSync(path.join(SRC, 'components', 'link', 'CountriesForm.tsx'), 'utf8')
    expect(form).toContain('t.titleCompany')
  })

  it('reads the surface from the caller and the sector', () => {
    expect(companyDetailsSurface({ callerOrgType: 'brokerage', packId: 'ae.real_estate' })).toBe('workspace')
    expect(companyDetailsSurface({ callerOrgType: 'managed_service', packId: 'ae.dpms' })).toBe('desk')
    expect(companyDetailsSurface({ callerOrgType: 'brokerage', packId: 'ae.dpms' })).toBe('dealer')
    expect(companyDetailsSurface({ callerOrgType: 'brokerage', packId: 'ae.csp' })).toBe('provider')
    expect(companyDetailsSurface({ callerOrgType: null, packId: 'ae.auditors' })).toBe('provider')
    expect(companyDetailsSurface({ callerOrgType: null, packId: 'ae.real_estate' })).toBe('workspace')
  })
})

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(full)
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : []
  })
}

/** Server actions under src/app whose body calls recordPartyCountry (or a desk or link wrapper of it). */
function countryActions(): string[] {
  const names: string[] = []
  for (const file of sourceFiles(APP)) {
    const text = fs.readFileSync(file, 'utf8')
    if (!text.includes("'use server'") || !/[rR]ecordPartyCountr/.test(text)) continue
    for (const part of text.split(/\nexport /).slice(1)) {
      const name = /^(?:async\s+)?function\s+(\w+)|^const\s+(\w+)/.exec(part)
      const found = name?.[1] ?? name?.[2]
      if (found !== undefined && /[rR]ecordPartyCountr/.test(part)) names.push(found)
    }
  }
  return names
}

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? path.join(SRC, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : null
  if (base === null) return null
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  return null
}

/** True when the page, or a file it imports (four steps deep), names one of the actions. */
function offersEdit(page: string, actions: string[]): boolean {
  const seen = new Set<string>()
  let frontier = [page]
  for (let depth = 0; depth <= 4 && frontier.length > 0; depth += 1) {
    const next: string[] = []
    for (const file of frontier) {
      if (seen.has(file)) continue
      seen.add(file)
      const text = fs.readFileSync(file, 'utf8')
      if (actions.some((action) => new RegExp(`\\b${action}\\b`).test(text))) return true
      for (const match of text.matchAll(/from\s+'([^']+)'/g)) {
        const resolved = match[1] !== undefined ? resolveImport(file, match[1]) : null
        if (resolved !== null && resolved.startsWith(SRC)) next.push(resolved)
      }
    }
    frontier = next
  }
  return false
}

describe('the named screen exists and offers the edit', () => {
  for (const surface of COMPANY_DETAILS_SURFACES) {
    it(`${surface}: the page exists`, () => {
      expect(fs.existsSync(path.join(APP, COMPANY_DETAILS_SCREEN[surface].route, 'page.tsx'))).toBe(true)
    })
  }

  const actions = countryActions()
  for (const surface of COMPANY_DETAILS_SURFACES) {
    it.skipIf(actions.length === 0)(`${surface}: the page offers the country edit (waits for the countries pass's first page action)`, () => {
      const page = path.join(APP, COMPANY_DETAILS_SCREEN[surface].route, 'page.tsx')
      expect(offersEdit(page, actions), `${COMPANY_DETAILS_SCREEN[surface].route} offers none of ${actions.join(', ')}`).toBe(true)
    })
  }
})
