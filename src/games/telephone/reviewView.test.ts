import { describe, expect, it } from 'vitest'
import type { ReviewPage } from './game'
import type { ReviewMsg } from './protocol'
import { foldReview, type ReviewView } from './reviewView'

const page = (n: number): ReviewPage =>
  n === 0 ? { kind: 'prompt', by: 'a', prompt: { kind: 'word', word: 'w' } } : { kind: n % 2 === 1 ? 'draw' : 'guess', by: 'b', drawing: [{ color: 0, size: 0, erase: false, pts: [n, n] }] }
let sent = 0
const msg = (chain: number, n: number, seq = sent++, term = 0): ReviewMsg => ({ type: 'review', term, seq, chain, page: n, total: 3, pageCount: 4, content: page(n) })
const shown = (v: ReviewView) => [...v.pages.keys()]

describe('foldReview', () => {
  it('starts a view from the first message', () => {
    const first = msg(0, 0, 7)
    expect(foldReview(null, first)).toEqual({ chain: 0, total: 3, pageCount: 4, page: 0, term: 0, seq: 7, pages: new Map([[0, page(0)]]) })
  })

  it('keeps earlier pages of the same chain and adds the new one on top', () => {
    let v = foldReview(null, msg(1, 0))
    v = foldReview(v, msg(1, 1))
    v = foldReview(v, msg(1, 2))
    expect(shown(v)).toEqual([0, 1, 2])
    expect(v.page).toBe(2)
    expect(v.pages.get(1)).toEqual(page(1))
  })

  it('drops the pages after a smaller page', () => {
    let v: ReviewView | null = null
    for (let n = 0; n <= 3; n++) v = foldReview(v, msg(0, n))
    v = foldReview(v, msg(0, 1))
    expect(shown(v)).toEqual([0, 1])
    expect(v.page).toBe(1)
  })

  it('starts over on a different chain', () => {
    let v: ReviewView | null = null
    for (let n = 0; n <= 3; n++) v = foldReview(v, msg(0, n))
    v = foldReview(v, msg(1, 0))
    expect(v.chain).toBe(1)
    expect(shown(v)).toEqual([0])
  })

  it('rebuilds a chain from the prompt up, as the host sends it after a reload or a step back across chains', () => {
    let v: ReviewView | null = foldReview(null, msg(2, 0))
    for (let n = 0; n <= 3; n++) v = foldReview(v, msg(0, n))
    v = foldReview(v, msg(0, 0))
    for (let n = 1; n <= 3; n++) v = foldReview(v, msg(0, n))
    expect(shown(v)).toEqual([0, 1, 2, 3])
    expect([...v.pages.values()]).toEqual([0, 1, 2, 3].map(page))
  })

  it('replaces a page that arrives twice', () => {
    let v = foldReview(null, msg(0, 0))
    v = foldReview(v, msg(0, 1))
    const again = foldReview(v, msg(0, 1))
    expect(shown(again)).toEqual([0, 1])
  })

  describe('messages that arrive out of order', () => {
    // The host sends pages 0, 1, 2 to a player who asked again; page 1 is too big for one frame and page 2 gets there first.
    it('fills the page that arrives late and keeps the screen where the newest message put it', () => {
      let v = foldReview(null, msg(1, 0, 10))
      v = foldReview(v, msg(1, 2, 12))
      expect(shown(v)).toEqual([0, 2])
      v = foldReview(v, msg(1, 1, 11))
      expect(shown(v)).toEqual([0, 1, 2])
      expect([...v.pages.values()]).toEqual([0, 1, 2].map(page))
      expect(v.page).toBe(2)
      expect(v.seq).toBe(12)
    })

    it('puts a page that arrives before every earlier one in order once they come', () => {
      let v = foldReview(null, msg(0, 3, 13))
      for (const [n, seq] of [[2, 12], [0, 10], [1, 11]] as const) v = foldReview(v, msg(0, n, seq))
      expect(shown(v)).toEqual([0, 1, 2, 3])
      expect(v.page).toBe(3)
    })

    it('ignores an older message for the page already shown or for another chain', () => {
      const v = foldReview(foldReview(null, msg(1, 0, 10)), msg(1, 1, 11))
      expect(foldReview(v, msg(1, 1, 9))).toBe(v)
      expect(foldReview(v, msg(0, 0, 8))).toBe(v)
    })

    it('does not bring back a page that a step back dropped', () => {
      let v: ReviewView | null = null
      for (let n = 0; n <= 3; n++) v = foldReview(v, msg(0, n, n))
      v = foldReview(v, msg(0, 1, 4))
      // The late copy of page 3 is older than the step back and is past the page on screen.
      expect(foldReview(v, msg(0, 3, 3))).toBe(v)
      expect(shown(v)).toEqual([0, 1])
    })

    it('treats a message of a newer term as newer whatever its seq', () => {
      let v = foldReview(null, msg(0, 0, 40, 1))
      v = foldReview(v, msg(0, 2, 0, 2))
      expect(v).toMatchObject({ term: 2, seq: 0, page: 2 })
      expect(shown(v)).toEqual([0, 2])
    })
  })
})
