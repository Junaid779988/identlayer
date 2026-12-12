/**
 * Where a company's country is corrected when the identity provider could
 * not be sent it (parity pass, 11 December 2026), so the refusal names a real
 * screen on each surface instead of "the company's details" or "the party's
 * record". The country is recorded by `recordPartyCountry` (countries pass),
 * which an officer, a deputy or the client's named desk officer may call on
 * the screens below, where each surface's officer reads a party's record,
 * and which the link holder may call from the link's identity screen.
 *
 * Pure apart from the words file, so it is tested without a server
 * (company-details-place.test.ts, which also holds each route to a page
 * that offers the edit).
 */
import type { OrgType } from '@identlayer/core'
import link from '../messages/en/link.json'
import { fill, WORDS } from './usecases/_words'

export type CompanyDetailsSurface = 'workspace' | 'desk' | 'dealer' | 'provider'

export const COMPANY_DETAILS_SURFACES: readonly CompanyDetailsSurface[] = ['workspace', 'desk', 'dealer', 'provider']

/**
 * The officer's screen for a party on each surface, as a route under
 * `src/app` (the directory of its page.tsx) and as a link. `[id]` is the
 * party's id on every surface but the provider's, where the officer's file
 * is the engagement's.
 */
export const COMPANY_DETAILS_SCREEN: Readonly<Record<CompanyDetailsSurface, { route: string; href: (id: string) => string }>> = {
  workspace: { route: 'console/(detail)/parties/[id]', href: (id) => `/console/parties/${id}` },
  desk: { route: 'desk/console/parties/[id]', href: (id) => `/desk/console/parties/${id}` },
  dealer: { route: 'dealer/officer/customers/[id]', href: (id) => `/dealer/officer/customers/${id}` },
  provider: { route: 'provider/officer/[id]', href: (id) => `/provider/officer/${id}` },
}

/**
 * The surface a refusal is read from: a managed service's own people work
 * on the desk; everyone else by their organisation's sector pack. A sector
 * with no screen of its own reads as the brokerage workspace.
 */
export function companyDetailsSurface(input: { callerOrgType: OrgType | null; packId: string }): CompanyDetailsSurface {
  if (input.callerOrgType === 'managed_service') return 'desk'
  if (input.packId === 'ae.dpms') return 'dealer'
  if (input.packId === 'ae.csp' || input.packId === 'ae.auditors') return 'provider'
  return 'workspace'
}

/**
 * What the link holder reads: the countries form on the same identity screen
 * (countries pass, `CountriesForm`), named by its own title, where the holder
 * may record the company's country (`recordPartyCountry` allows the holder of
 * the link once they have agreed to the checks). Names no officer (rule 3).
 */
export function companyDetailsMissingForLink(): string {
  return fill(WORDS.identity.companyDetailsMissing, { section: link.identity.countries.titleCompany })
}

/** What signed-in staff read. */
export function companyDetailsMissingForStaff(surface: CompanyDetailsSurface): string {
  return fill(WORDS.identity.companyDetailsMissingStaff, { screen: WORDS.identity.companyDetailsScreen[surface] })
}
