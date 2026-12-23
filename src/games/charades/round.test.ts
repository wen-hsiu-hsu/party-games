import { describe, expect, it } from 'vitest'
import {
  initialRound,
  MAX_SKIPS,
  roundReducer,
  score,
  type RoundAction,
  type RoundState,
} from './round'

const words = ['甲', '乙', '丙', '丁', '戊', '己', '庚']
const keepOrder = (list: string[]) => list

function run(actions: RoundAction[], from: RoundState = initialRound): RoundState {
  return actions.reduce(roundReducer, from)
}

const start = (overrides: Partial<Extract<RoundAction, { type: 'start' }>> = {}): RoundAction => ({
  type: 'start',
  words,
  seconds: 60,
  now: 1_000,
  shuffle: keepOrder,
  ...overrides,
})

describe('roundReducer', () => {
  it('starts a round with a deadline, a full skip allowance and the first word on top', () => {
    expect(run([start()])).toEqual({
      phase: 'playing',
      deck: words,
      index: 0,
      results: [],
      skipsLeft: MAX_SKIPS,
      endsAt: 1_000 + 60_000,
    })
  })

  it('deals a shuffled copy of the bank and leaves the bank untouched', () => {
    const bank = [...words]
    const state = run([start({ words: bank, shuffle: (list) => [...list].reverse() })])
    expect(state).toMatchObject({ deck: [...words].reverse() })
    expect(bank).toEqual(words)
  })

  it('uses a real shuffle by default that keeps every word exactly once', () => {
    const state = run([start({ shuffle: undefined })])
    expect(state.phase === 'playing' && [...state.deck].sort()).toEqual([...words].sort())
  })

  it('does not start without words', () => {
    expect(run([start({ words: [] })])).toEqual(initialRound)
  })

  it('records answers in order and advances', () => {
    const state = run([start(), { type: 'correct' }, { type: 'skip' }, { type: 'correct' }])
    expect(state).toMatchObject({
      phase: 'playing',
      index: 3,
      skipsLeft: MAX_SKIPS - 1,
      results: [
        { word: '甲', outcome: 'correct' },
        { word: '乙', outcome: 'skipped' },
        { word: '丙', outcome: 'correct' },
      ],
    })
  })

  it('ignores skips once the allowance is used up', () => {
    const afterThree = run([start(), { type: 'skip' }, { type: 'skip' }, { type: 'skip' }])
    expect(afterThree).toMatchObject({ index: 3, skipsLeft: 0 })
    expect(run([{ type: 'skip' }], afterThree)).toEqual(afterThree)
  })

  it('still lets a correct answer through when skips are gone', () => {
    const state = run([start(), { type: 'skip' }, { type: 'skip' }, { type: 'skip' }, { type: 'correct' }])
    expect(state).toMatchObject({ index: 4, skipsLeft: 0 })
    expect(state.phase === 'playing' && state.results.at(-1)).toEqual({ word: '丁', outcome: 'correct' })
  })

  it('ends the round when the deck runs out, keeping every result in order', () => {
    const state = run([start({ words: ['甲', '乙'] }), { type: 'skip' }, { type: 'correct' }])
    expect(state).toEqual({
      phase: 'ended',
      results: [
        { word: '甲', outcome: 'skipped' },
        { word: '乙', outcome: 'correct' },
      ],
    })
  })

  it('ends the round when the last word is skipped', () => {
    const state = run([start({ words: ['甲', '乙'] }), { type: 'correct' }, { type: 'skip' }])
    expect(state).toEqual({
      phase: 'ended',
      results: [
        { word: '甲', outcome: 'correct' },
        { word: '乙', outcome: 'skipped' },
      ],
    })
  })

  it('does not record the word on screen when time runs out', () => {
    const state = run([start(), { type: 'correct' }, { type: 'skip' }, { type: 'timeUp' }])
    expect(state).toEqual({
      phase: 'ended',
      results: [
        { word: '甲', outcome: 'correct' },
        { word: '乙', outcome: 'skipped' },
      ],
    })
  })

  it('can end with no results at all', () => {
    expect(run([start(), { type: 'timeUp' }])).toEqual({ phase: 'ended', results: [] })
  })

  it('ignores answers outside a running round', () => {
    const ended = run([start(), { type: 'timeUp' }])
    for (const action of [{ type: 'correct' }, { type: 'skip' }, { type: 'timeUp' }] as const) {
      expect(run([action])).toEqual(initialRound)
      expect(run([action], ended)).toEqual(ended)
    }
  })

  it('resets to setup from any phase', () => {
    expect(run([start(), { type: 'reset' }])).toEqual(initialRound)
    expect(run([start(), { type: 'timeUp' }, { type: 'reset' }])).toEqual(initialRound)
  })

  it('can start again from the ended screen with a fresh deadline and skips', () => {
    const state = run([
      start(),
      { type: 'skip' },
      { type: 'timeUp' },
      start({ now: 5_000, seconds: 30 }),
    ])
    expect(state).toMatchObject({
      phase: 'playing',
      index: 0,
      results: [],
      skipsLeft: MAX_SKIPS,
      endsAt: 35_000,
    })
  })
})

describe('score', () => {
  it('counts only correct answers; skips do not change it', () => {
    expect(
      score([
        { word: '甲', outcome: 'correct' },
        { word: '乙', outcome: 'skipped' },
        { word: '丙', outcome: 'correct' },
        { word: '丁', outcome: 'skipped' },
      ]),
    ).toBe(2)
    expect(score([])).toBe(0)
  })
})
