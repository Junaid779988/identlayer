/**
 * Review of the calls pass, 11 December 2026. No sector pack defines source
 * of funds or wealth types (packages/core/src/sectors, see APP_GUIDE), so the
 * party page offers the platform's list, the one submitSourceOfFunds accepts.
 * The page kept its own copy, which could drift from what the use-case
 * accepts and turn a choice on the form into "invalid input". It now offers
 * the use-case's list itself.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(import.meta.dirname, '..')

describe('the party page offers the source types the use-case accepts', () => {
  it('declares no list of its own and imports SOURCE_TYPES from the use-cases', () => {
    const page = fs.readFileSync(path.join(SRC, 'components/console/screens/PartyScreen.tsx'), 'utf8')
    expect(page).not.toMatch(/const SOURCE_TYPES\s*=/)
    expect(page).toMatch(/import \{[^}]*\bSOURCE_TYPES\b[^}]*\} from '@\/server\/usecases'/)
  })
})
