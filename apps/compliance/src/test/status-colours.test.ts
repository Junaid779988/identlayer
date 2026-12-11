/**
 * Status colours as accents (owner links and word check pass, 10 December 2026; open question 258).
 *
 * Brief 6.3 gives cleared, hold and declined to the statuses ("Status is never shown by colour alone: always icon plus
 * label") and 6.7 names three more places for them: the status pill, the summary card's "status 50 tint" and the
 * deadline chip. The app also uses them where no status is shown: form errors in declined-700, a sector table in
 * `packages/ui/src/sectors.ts`, the risk meter's segments, the danger button, uploaded files in cleared-700. Whether
 * such an accent is allowed is the owner's call (question 258), so this test does not decide it: it holds every
 * use of a status colour utility (bg, text, border, fill, stroke, ring, outline, gradient, decoration, divide, accent
 * and caret, any shade), and every direct use of their design tokens (`var(--declined-700)` in a style, an SVG
 * attribute or a stylesheet, review of the owner links pass), to the files and counts below, so a new use, or a use in a new file, fails until it is
 * checked against brief 6.3 and the list is changed here. The status icons themselves are held by
 * status-icons.test.ts. The progress status is cobalt, the brand colour, and is not counted.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const repo = path.resolve(import.meta.dirname, '..', '..', '..', '..')
const ROOTS = [path.join(repo, 'apps', 'compliance', 'src'), path.join(repo, 'packages', 'ui', 'src')]
/* A utility, or the design token named directly (var(--cleared-50) in a style, an SVG attribute or a stylesheet). */
const STATUS_COLOUR = /\b(?:bg|text|border|fill|stroke|ring|outline|from|to|via|decoration|divide|accent|caret)-(?:cleared|hold|declined)-[0-9]+\b|var\(--(?:color-)?(?:cleared|hold|declined)-[0-9]+\)/g

/** Every file that uses a status colour utility, with its count, as of 10 December 2026. */
export const STATUS_COLOUR_USES: Record<string, number> = {
  /* Marketing stylesheets naming the tokens directly (review of the owner links pass, 11 December 2026). */
  'apps/compliance/src/components/marketing/company/company.css': 4,
  'apps/compliance/src/components/marketing/how/how.css': 1,
  'apps/compliance/src/components/marketing/inspection/inspection.css': 4,
  'apps/compliance/src/components/marketing/sectors/sectors.css': 1,
  'apps/compliance/src/components/marketing/security/security.css': 1,
  'apps/compliance/src/app/f/[fileNumber]/page.tsx': 2,
  'apps/compliance/src/components/account/AccountForm.tsx': 2,
  'apps/compliance/src/components/account/OfficerApprovalNotice.tsx': 3,
  'apps/compliance/src/components/account/parts.tsx': 4,
  'apps/compliance/src/components/api/ApiControls.tsx': 2,
  'apps/compliance/src/components/console/CopyField.tsx': 1,
  'apps/compliance/src/components/console/OfficerForm.tsx': 2,
  'apps/compliance/src/components/console/parts.tsx': 6,
  'apps/compliance/src/components/console/screens/DecisionScreen.tsx': 1,
  'apps/compliance/src/components/console/screens/PartyScreen.tsx': 2,
  'apps/compliance/src/components/console/screens/RiskScreen.tsx': 2,
  'apps/compliance/src/components/console/screens/RiskVersionScreen.tsx': 2,
  'apps/compliance/src/components/dealer/RecordSaleForm.tsx': 2,
  'apps/compliance/src/components/desk/parts.tsx': 1,
  'apps/compliance/src/components/files/BuyerFilePanel.tsx': 1,
  'apps/compliance/src/components/files/VerifyForm.tsx': 8,
  'apps/compliance/src/components/files/parts.tsx': 12,
  'apps/compliance/src/components/inspection/ExportForm.tsx': 2,
  'apps/compliance/src/components/inspection/parts.tsx': 3,
  'apps/compliance/src/components/link/FundsForm.tsx': 5,
  'apps/compliance/src/components/link/ReviewScreen.tsx': 2,
  'apps/compliance/src/components/link/parts.tsx': 2,
  'apps/compliance/src/components/programme/BraBuilder.tsx': 5,
  'apps/compliance/src/components/programme/PolicyEditor.tsx': 2,
  'apps/compliance/src/components/reuse/ReuseStep.tsx': 1,
  'apps/compliance/src/components/reuse/ReusedIdentities.tsx': 1,
  'apps/compliance/src/components/sectors/engagement.tsx': 6,
  'apps/compliance/src/components/workspace/BrandingForm.tsx': 2,
  'apps/compliance/src/components/workspace/NewDealForm.tsx': 2,
  'apps/compliance/src/components/workspace/SendLinkPanel.tsx': 2,
  'apps/compliance/src/components/workspace/SettingsForms.tsx': 2,
  'apps/compliance/src/design-demo/ColourSection.tsx': 11,
  'apps/compliance/src/design-demo/RecordKinds.tsx': 2,
  'packages/ui/src/Button.tsx': 3,
  'packages/ui/src/CompletionCheck.tsx': 2,
  'packages/ui/src/DeadlineChip.tsx': 4,
  'packages/ui/src/DropdownMenu.tsx': 3,
  'packages/ui/src/RiskMeter.tsx': 6,
  'packages/ui/src/Toast.tsx': 2,
  'packages/ui/src/UploadTile.tsx': 2,
  'packages/ui/src/forms.tsx': 4,
  'packages/ui/src/sectors.ts': 9,
}

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : files(full)
    return /\.(tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : []
  })
}

export function statusColourUses(source: string): number {
  return source.match(STATUS_COLOUR)?.length ?? 0
}

describe('status colours (brief 6.3, question 258)', () => {
  it('counts every utility of the three status families and no other colour', () => {
    expect(statusColourUses('bg-hold-50 text-hold-700 border-declined-500 fill-cleared-500 ring-hold-500')).toBe(5)
    expect(statusColourUses('bg-cobalt-50 text-ink-2 bg-lagoon-100 text-holding-700 bg-hold text-declined')).toBe(0)
  })

  it('counts the design tokens named directly too, in a style, an SVG attribute or a stylesheet (review of the owner links pass)', () => {
    /* Before, var(--cleared-50) in packages/ui/src/CompletionCheck.tsx and eleven var(--declined-700) and var(--cleared-700) in marketing stylesheets were not counted. */
    expect(statusColourUses('<circle fill="var(--cleared-50)" />')).toBe(1)
    expect(statusColourUses('color: var(--declined-700); border-block: 1px solid var(--color-hold-500);')).toBe(2)
    expect(statusColourUses('color: var(--cobalt-700); color: var(--holding-700)')).toBe(0)
    expect(files(path.join(repo, 'apps', 'compliance', 'src', 'components', 'marketing')).some((file) => file.endsWith('.css'))).toBe(true)
  })

  it('uses them only in the listed files, as often as listed', () => {
    const found: Record<string, number> = {}
    for (const root of ROOTS) {
      for (const file of files(root)) {
        const uses = statusColourUses(fs.readFileSync(file, 'utf8'))
        if (uses > 0) found[path.relative(repo, file).split(path.sep).join('/')] = uses
      }
    }
    expect(found).toEqual(STATUS_COLOUR_USES)
  })
})
