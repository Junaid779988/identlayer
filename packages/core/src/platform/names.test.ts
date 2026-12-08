import { describe, expect, it } from 'vitest'
import { canonicalParticle, foldName, normaliseArabic, normaliseName, stripGluedArticle } from './names'

const key = (name: string) => normaliseName(name).key

describe('foldName', () => {
  it('strips diacritics and folds case (R2, R3, R5)', () => {
    expect(foldName('José Démo ÑANDÚ')).toBe('jose demo nandu')
    expect(foldName('Ｄｅｍｏ')).toBe('demo')
  })

  it('maps letters that do not decompose (R4)', () => {
    expect(foldName('Straße Søren Łukasz Þór Ærø')).toBe('strasse soren lukasz thor aero')
  })

  it('removes apostrophes and turns other punctuation into spaces (R6, R7, R8)', () => {
    expect(foldName("O'Brien")).toBe('obrien')
    expect(foldName('Sa’id   Al-Rashid,  Demo.')).toBe('said al rashid demo')
    expect(foldName('  Demo\tTrading / L.L.C  ')).toBe('demo trading l l c')
  })
})

describe('normaliseArabic (R1)', () => {
  it('unifies alef variants', () => {
    expect(normaliseArabic('أحمد إبراهيم آدم ٱلله')).toBe('احمد ابراهيم ادم الله')
  })

  it('maps ta marbuta and alef maqsura, removes tatweel and harakat', () => {
    expect(normaliseArabic('فاطمة')).toBe('فاطمه')
    expect(normaliseArabic('مصطفى')).toBe('مصطفي')
    expect(normaliseArabic('محـــمد')).toBe('محمد')
    expect(normaliseArabic('مُحَمَّد')).toBe('محمد')
  })

  it('makes spelling variants of one Arabic name equal', () => {
    expect(key('أَحْمَد الرَّاشِد')).toBe(key('احمد راشد'))
    expect(key('فاطمة')).toBe(key('فاطمه'))
  })
})

describe('particles (R9)', () => {
  it('brings article spellings together', () => {
    expect(canonicalParticle('el')).toEqual(['al'])
    expect(canonicalParticle('ul')).toEqual(['al'])
    expect(key('Ahmed El-Rashid Demo')).toBe(key('Ahmed Al Rashid Demo'))
  })

  it('brings bin, ben and ibn together', () => {
    expect(normaliseName('Khalid ibn Demo').tokens).toEqual(['khalid', 'bin', 'demo'])
    expect(key('Khalid Ben Demo')).toBe(key('Khalid bin Demo'))
  })

  it('brings abd forms together', () => {
    expect(normaliseName('Abdul Rahman Demo').tokens).toEqual(['abd', 'al', 'rahman', 'demo'])
    expect(key('Abdul Rahman Demo')).toBe(key('Abd al-Rahman Demo'))
    expect(key('Abdel Rahman Demo')).toBe(key('Abdulrahman Demo'))
    expect(key('Abdullah Demo')).toBe(key('Abd Allah Demo'))
    expect(key('Abdallah Demo')).toBe(key('Abdullah Demo'))
  })

  it('does not split names that merely start with al', () => {
    expect(normaliseName('Ali Alan Albert').tokens).toEqual(['ali', 'alan', 'albert'])
    expect(stripGluedArticle('ali')).toBeNull()
    expect(stripGluedArticle('alan')).toBeNull()
    expect(stripGluedArticle('alrashid')).toBe('rashid')
    expect(stripGluedArticle('elsayed')).toBe('sayed')
  })

  it('handles Arabic script particles', () => {
    expect(normaliseName('خالد ابن الوليد').tokens).toEqual(['خالد', 'بن', 'وليد'])
  })
})

describe('match key (R10)', () => {
  it('ignores word order and the article', () => {
    expect(key('Rashid, Ahmed Al')).toBe('ahmed rashid')
    expect(key('Ahmed al-Rashid')).toBe('ahmed rashid')
  })

  it('keeps the original and gives an empty key for empty input', () => {
    expect(normaliseName('  ').tokens).toEqual([])
    expect(normaliseName('  ').key).toBe('')
    expect(normaliseName('Demo  Buyer').original).toBe('Demo  Buyer')
  })
})
