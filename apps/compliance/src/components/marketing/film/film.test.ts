import { describe, expect, it } from 'vitest'
import { arrive, chapterTime, FILM, frame, TIMES } from './film'

describe('the hero film', () => {
  it('starts empty and ends with every sheet landed and the fingerprint shown', () => {
    expect(frame(0)).toMatchObject({ landed: 0, cash: 0, sign: 0, fingerprint: false })
    expect(frame(0).sheets.every((x) => x === 0)).toBe(true)
    const end = frame(FILM.duration)
    expect(end).toMatchObject({ landed: 6, cash: 1, sign: 1, fingerprint: true })
    expect(end.sheets.every((x) => x === 1)).toBe(true)
  })

  it('lands one sheet per step, on the times in the storyboard', () => {
    expect([1.2, 3.4, 5.6, 7.8, 10.0, 12.2].map((t, index) => Math.round(arrive(index) * 10) / 10)).toEqual([1.2, 3.4, 5.6, 7.8, 10, 12.2])
    for (let index = 0; index < FILM.sheets; index += 1) {
      expect(frame(arrive(index) + FILM.land).landed).toBe(index + 1)
      expect(frame(arrive(index) - 0.01).landed).toBe(index)
    }
    expect(TIMES).toHaveLength(FILM.sheets + 1)
  })

  it('shows the fingerprint from 13.55 s, as the storyboard asks (about 13.6 s)', () => {
    expect(frame(13.5).fingerprint).toBe(false)
    expect(frame(13.6).fingerprint).toBe(true)
  })

  it('jumps each chapter to a frame where its own sheet is on top', () => {
    for (let index = 0; index < FILM.sheets; index += 1) expect(frame(chapterTime(index)).landed).toBe(index + 1)
  })
})
