import { describe, expect, it } from 'vitest'
import type { ReviewPage } from './game'
import type { ReviewMsg } from './protocol'
import { foldReview, type ReviewView } from './reviewView'

const page = (n: number): ReviewPage =>
  n === 0 ? { kind: 'prompt', by: 'a', prompt: { kind: 'word', word: 'w' } } : { kind: n % 2 === 1 ? 'draw' : 'guess', by: 'b', drawing: [{ color: 0, size: 0, erase: false, pts: [n, n] }] }
const msg = (chain: number, n: number): ReviewMsg => ({ type: 'review', term: 0, chain, page: n, total: 3, pageCount: 4, content: page(n) })
const shown = (v: ReviewView) => [...v.pages.keys()]

describe('foldReview', () => {
  it('starts a view from the first message', () => {
    expect(foldReview(null, msg(0, 0))).toEqual({ chain: 0, total: 3, pageCount: 4, page: 0, pages: new Map([[0, page(0)]]) })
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
})
