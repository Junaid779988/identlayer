/**
 * Trusts on every surface (11 December 2026), at 390 and 1440:
 *
 * 1. The console party page of a trust with no group of beneficiaries offers
 *    the officer "Record the beneficiaries as a group"; saving it shows the
 *    group and the form goes. The owner, who decides nothing, is not offered it.
 * 2. The dealer officer's customer file names each role in words ("Trustee",
 *    never the stored "trustee") and shows the group of beneficiaries.
 * 3. The provider officer's file shows the trust's group of beneficiaries,
 *    and the staff engagement page's role choice offers the trust roles.
 * 4. Trusts leftovers pass: a trust's ownership section is worded for a
 *    trust, and a company's ownership tree shows the group of beneficiaries
 *    beneath the trust it holds.
 *
 * It runs on its own server, with scripts/trust-surfaces-fixtures.ts on top
 * of the seed:
 *
 *   NEXT_DIST_DIR=.next-trusts node_modules/.bin/next build
 *   E2E_PORT=3382 E2E_DATA_NAME=trusts-e2e NEXT_DIST_DIR=.next-trusts \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/trust-surfaces-fixtures.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=trust-surfaces
 *
 * With TRUST_SHOTS=1 it saves console/party-trust-group-form,
 * console/party-trust-group, dpms/customer-trust, csp-auditors/provider-officer-id-trust
 * csp-auditors/provider-engagement-trust-roles and console/party-company-trust-group, each with its detail
 * (e2e/key-screen.ts), at 390 and 1440, device scale factor 2, under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser } from '@playwright/test'
import { signInAs, streamed, type PersonaId } from './helpers'
import { keyScreenWithDetail } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['TRUST_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const

interface Fixtures {
  realEstate: { partyId: string; name: string }
  dealer: { customerId: string; name: string }
  csp: { engagementId: string; clientPartyId: string; name: string }
  companyWithTrust: { partyId: string; name: string; trustName: string }
}
const dataDir = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')
const fixtures = (): Fixtures => JSON.parse(fs.readFileSync(path.join(dataDir, 'trust-surfaces-fixtures.json'), 'utf8')) as Fixtures

async function signedIn(browser: Browser, persona: PersonaId, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

test('the officer records a trust\'s beneficiaries as a group on the console, and the owner is not offered it', async ({ browser }) => {
  const trust = fixtures().realEstate
  const address = `/console/parties/${encodeURIComponent(trust.partyId)}`

  const owner = await signedIn(browser, 'owner', 1440)
  await owner.page.goto(address)
  await streamed(owner.page)
  await expect(owner.page.locator('#ownership')).toBeVisible()
  await expect(owner.page.getByTestId('beneficiary-class-form')).toHaveCount(0)
  await owner.context.close()

  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await page.goto(address)
    await streamed(page)
    const ownership = page.locator('#ownership')
    await expect(ownership).toContainText('Trustee')
    await expect(ownership).toContainText('Settlor')
    if (width === 390) {
      /* The first width only looks; the second saves, since the group is saved once. */
      const form = page.getByTestId('beneficiary-class-form')
      await expect(form).toBeVisible()
      if (SHOTS) await keyScreenWithDetail(page.locator('#ownership'), 'console', 'party-trust-group-form', width)
      await context.close()
      continue
    }
    const form = page.getByTestId('beneficiary-class-form')
    await expect(form).toBeVisible()
    if (SHOTS) await keyScreenWithDetail(page.locator('#ownership'), 'console', 'party-trust-group-form', width)
    await form.getByLabel('The group of beneficiaries').fill('Demo grandchildren of the settlor')
    /* With a card, the button sits in the card beside the form, tied to it by its form attribute. */
    await page.getByRole('button', { name: 'Save the group' }).click()
    await expect(page.getByTestId('beneficiary-class')).toHaveText('Beneficiaries recorded as a group: Demo grandchildren of the settlor')
    await expect(page.getByTestId('beneficiary-class-form')).toHaveCount(0)
    await context.close()
  }

  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await page.goto(address)
    await streamed(page)
    await expect(page.getByTestId('beneficiary-class')).toBeVisible()
    if (SHOTS) await keyScreenWithDetail(page.locator('#ownership'), 'console', 'party-trust-group', width)
    await context.close()
  }
})

test('the dealer officer\'s customer file names each role in words and shows the group', async ({ browser }) => {
  const customer = fixtures().dealer
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'dealer-officer', width)
    await page.goto(`/dealer/officer/customers/${encodeURIComponent(customer.customerId)}`)
    await streamed(page)
    const owners = page.locator('#owners')
    await expect(owners.getByTestId('owner-role')).toHaveText('Trustee')
    await expect(owners).not.toContainText('trustee')
    await expect(owners.getByTestId('beneficiary-class')).toHaveText('Beneficiaries recorded as a group: Demo nieces and nephews of the settlor')
    if (SHOTS) await keyScreenWithDetail(owners, 'dpms', 'customer-trust', width)
    await context.close()
  }
})

test('the provider officer\'s file shows the group, and the engagement page offers the trust roles', async ({ browser }) => {
  const engagement = fixtures().csp
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'csp-officer', width)
    await page.goto(`/provider/officer/${encodeURIComponent(engagement.engagementId)}`)
    await streamed(page)
    const parties = page.locator('#parties')
    await expect(parties.getByTestId('beneficiary-class')).toHaveText('Beneficiaries recorded as a group: Demo grandchildren of the settlor')
    await expect(parties).toContainText('Trustee')
    await expect(parties).toContainText('Settlor')
    if (SHOTS) await keyScreenWithDetail(parties, 'csp-auditors', 'provider-officer-id-trust', width)
    await context.close()
  }
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'csp-staff', width)
    await page.goto(`/provider/engagements/${encodeURIComponent(engagement.engagementId)}`)
    await streamed(page)
    await page.getByTestId('add-owner').locator('summary').click()
    const form = page.getByTestId('add-owner-form')
    for (const role of ['Owner', 'Trustee', 'Settlor', 'Beneficiary', 'Protector']) await expect(form.getByRole('radio', { name: new RegExp(`^${role}( |$)`) })).toBeVisible()
    await expect(form).toContainText('Only beneath a trust, for someone its documents name. No share is recorded.')
    if (SHOTS) await keyScreenWithDetail(form, 'csp-auditors', 'provider-engagement-trust-roles', width)
    await context.close()
  }
})

test('a trust\'s ownership section is worded for a trust, and a company\'s tree shows the group beneath the trust it holds', async ({ browser }) => {
  const { realEstate, companyWithTrust } = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await page.goto(`/console/parties/${encodeURIComponent(realEstate.partyId)}`)
    await streamed(page)
    const trustSection = page.locator('#ownership')
    await expect(trustSection).toContainText('or controls the trust by other means, must be identified')
    await expect(trustSection).not.toContainText('controls the company')
    await expect(trustSection.locator('[data-source="ER-058"]')).toBeVisible()

    await page.goto(`/console/parties/${encodeURIComponent(companyWithTrust.partyId)}`)
    await streamed(page)
    const ownership = page.locator('#ownership')
    await expect(ownership).toContainText('controls the company')
    const group = ownership.getByTestId('tree-beneficiary-class')
    await expect(group).toHaveAttribute('data-trust', companyWithTrust.trustName)
    await expect(group).toContainText('Demo grandchildren of the settlor')
    await expect(group).toContainText('Beneficiaries, recorded as a group')
    await expect(ownership.locator('[data-owner="Demo Trustee Achebe"]')).toBeVisible()
    if (SHOTS) await keyScreenWithDetail(ownership, 'console', 'party-company-trust-group', width)
    await context.close()
  }
})
