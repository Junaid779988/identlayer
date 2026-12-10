/**
 * The new deal wizard says why a community or unit is refused (hardening
 * review, 10 December 2026). The hardening pass refused names holding an
 * address or a refused word (core nameRefusal, ./_names.ts), but the step
 * check named only the field, so the screen said "Enter the community or
 * building name." under a name the agent had entered. The check now names
 * the fields refused for their words, and the screen shows its own words
 * for them (workspace.json dealNew.nameRefused, which names no compliance word: agents never see one; e2e/name-refusals.spec.ts).
 */
import { tippingOffWords } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import workspace from '../../messages/en/workspace.json'
import { seededHarness, type Harness } from '../../test/harness'
import { checkNewDealStep } from './index'

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

const property = { type: 'sale', emirate: 'Dubai', tenure: 'freehold' }

describe('the new deal step check', () => {
  it('names a community or unit refused for an address or a refused word apart from one left empty', async () => {
    const agent = h.as('agent')
    expect(await checkNewDealStep(agent, { step: 'property', deal: { ...property, community: 'Demo Report Court', unit: '4' } })).toEqual({ ok: false, fields: ['community'], refused: ['community'] })
    expect(await checkNewDealStep(agent, { step: 'property', deal: { ...property, community: 'Demo Court', unit: 'demo-unit.ae' } })).toEqual({ ok: false, fields: ['unit'], refused: ['unit'] })
    expect(await checkNewDealStep(agent, { step: 'review', deal: { ...property, community: 'Demo SARs Court', unit: '', priceAed: null } })).toEqual({ ok: false, fields: ['community', 'unit'], refused: ['community'] })
    /* Empty is still only empty. */
    expect(await checkNewDealStep(agent, { step: 'property', deal: { ...property, community: '', unit: '4' } })).toEqual({ ok: false, fields: ['community'] })
  })
  it('says why in words an agent may read', () => {
    expect(workspace.dealNew.nameRefused).toMatch(/web address/)
    expect(tippingOffWords(workspace.dealNew.nameRefused)).toEqual([])
  })
})
