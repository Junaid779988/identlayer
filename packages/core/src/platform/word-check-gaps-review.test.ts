/**
 * Adversarial review of the gaps pass (10 December 2026). The gaps pass listed the marks that split letters one by one,
 * so any other punctuation or symbol still hid a word ("S★T★R", "r→e→p→o→r→t", "re§port"), and the regional indicator
 * letters (U+1F1E6 to U+1F1FF), drawn as boxed capitals like the negative squared letters, were read as nothing.
 * Every case below passed the check before this review (question 247).
 */
import { describe, expect, it } from 'vitest'
import { assertNoTippingOff, nameRefusal, tippingOffWords, TippingOffEmailError } from './email'

function expectRefused(written: string): void {
  const label = JSON.stringify(written)
  expect(tippingOffWords(`Demo ${written} Court`), label).not.toEqual([])
  expect(nameRefusal(`Demo ${written} Court`), label).not.toBeNull()
  expect(() => assertNoTippingOff({ subject: 'Demo Realty', text: `Your file: ${written}.` }), label).toThrow(TippingOffEmailError)
}

function expectOrdinary(name: string): void {
  expect(tippingOffWords(name), name).toEqual([])
  expect(nameRefusal(name), name).toBeNull()
}

const regional = (word: string) => Array.from(word.toUpperCase(), (char) => String.fromCodePoint(0x1f1e6 + char.charCodeAt(0) - 65)).join('')

describe('gaps review: any punctuation or symbol splits letters', () => {
  it('splits single letters and pieces with marks the gaps pass did not list', () => {
    const marks = ['・', '∗', '★', '→', '─', '‿', '§', '¶', '✴', '♦', '×', '⸳', '։', '׀', '⦁', '\u{1F539}', '£']
    for (const mark of marks) {
      expectRefused(`S${mark}T${mark}R`)
      expectRefused(`r${mark}e${mark}p${mark}o${mark}r${mark}t`)
      expectRefused(`rep${mark}ort`)
      expectRefused(`po${mark}lice`)
    }
  })
})

describe('gaps review: regional indicator letters', () => {
  it('reads them as capitals, together or split', () => {
    for (const word of ['str', 'fiu', 'report', 'hold', 'police', 'frozen']) {
      expectRefused(regional(word))
      expectRefused(Array.from(regional(word)).join(' '))
    }
  })
})

describe('gaps review: ordinary names with symbols still pass', () => {
  it('stars, arrows, section signs, flags and the like', () => {
    for (const name of [
      'Demo ★ Realty', 'Demo Realty ★★★', 'Demo → Marina Court', 'Demo A × B Trading', 'Demo § 2 Court', 'Demo Café ¶ Bistro',
      `Demo ${regional('ae')} Homes`, `${regional('gb')} Demo Advisers`, 'Demo Realty™', 'Demo Realty®', 'Demo © Media', 'Demo £ Lettings',
      'Demo \u{1F3E0} Homes', 'Demo Palm • Villa • Court', 'Demo J★P★M Holdings', 'Demo Re ★ Sort', 'Demo Po → Box 5',
    ]) {
      expectOrdinary(name)
    }
  })
})
