import { describe, expect, it } from 'vitest'
import type { Drawing } from './drawing'
import { GRACE_MS, pickWords, reduce, reviewPage, startGame, submitted, taskFor, type Game } from './game'
import type { Player, PlayerId } from './player'

const id = (i: number) => `${i}`.padStart(16, '0') as PlayerId
const players = (n: number): Player[] => Array.from({ length: n }, (_, i) => ({ id: id(i), name: `p${i}` }))
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`)
const seconds = { draw: 90, guess: 60 }
// A drawing that says who made it and when, so a test can tell pages apart.
const mark = (player: number, step: number): Drawing => [{ color: 0, size: 0, erase: false, pts: [player, step] }]

const T0 = 1_000_000

function running(g: Game) {
  if (g.phase !== 'step') throw new Error(`expected a running game, got ${g.phase}`)
  return g
}

function reviewing(g: Game) {
  if (g.phase !== 'review') throw new Error(`expected a review, got ${g.phase}`)
  return g
}

/** A game whose every step has been submitted, so it is on chain 0, page 0 of its review. */
function played(n: number): Game {
  let g = startGame(players(n), words(n), seconds, T0)
  for (let step = 0; step < n; step++) g = submitAll(g, T0 + step)
  return reviewing(g)
}

function submitAll(g: Game, now: number): Game {
  const r = running(g)
  return r.players.reduce<Game>((acc, p, i) => reduce(acc, { type: 'submit', by: p.id, step: r.step, drawing: mark(i, r.step), now }), r)
}

describe('startGame', () => {
  it('gives each player their own word and a draw deadline', () => {
    const g = running(startGame(players(3), words(3), seconds, T0))
    expect(g.step).toBe(0)
    expect(g.endsAt).toBe(T0 + 90_000)
    expect(g.chains.map((c) => [c.owner, c.prompt])).toEqual([0, 1, 2].map((i) => [id(i), { kind: 'word', word: `w${i}` }]))
    expect(taskFor(g, id(1))).toEqual({ step: 0, total: 3, kind: 'draw', show: { kind: 'word', word: 'w1' }, endsAt: T0 + 90_000 })
  })
})

describe('submit', () => {
  it('advances to a guess step once everyone is in, without waiting for the deadline', () => {
    let g = startGame(players(3), words(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(0), step: 0, drawing: mark(0, 0), now: T0 + 1 })
    g = reduce(g, { type: 'submit', by: id(1), step: 0, drawing: mark(1, 0), now: T0 + 2 })
    expect(running(g).step).toBe(0)
    expect(submitted(running(g))).toEqual([id(0), id(1)])
    g = reduce(g, { type: 'submit', by: id(2), step: 0, drawing: mark(2, 0), now: T0 + 3 })
    const r = running(g)
    expect(r.step).toBe(1)
    expect(r.endsAt).toBe(T0 + 3 + 60_000)
    expect(submitted(r)).toEqual([])
  })

  it('counts a second submit once and keeps the first page', () => {
    let g = startGame(players(3), words(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(0), step: 0, drawing: mark(0, 0), now: T0 })
    const again = reduce(g, { type: 'submit', by: id(0), step: 0, drawing: mark(9, 9), now: T0 })
    expect(again).toBe(g)
  })

  it('ignores a submit for another step', () => {
    let g = submitAll(startGame(players(3), words(3), seconds, T0), T0)
    expect(running(g).step).toBe(1)
    const late = reduce(g, { type: 'submit', by: id(0), step: 0, drawing: mark(0, 0), now: T0 })
    expect(late).toBe(g)
    g = reduce(g, { type: 'submit', by: id(0), step: 2, drawing: mark(0, 2), now: T0 })
    expect(submitted(running(g))).toEqual([])
  })

  it('ignores a player who is not in the game', () => {
    const g = startGame(players(3), words(3), seconds, T0)
    expect(reduce(g, { type: 'submit', by: id(7), step: 0, drawing: [], now: T0 })).toBe(g)
  })
})

describe('tick', () => {
  it('waits out the grace period after the deadline, then fills blanks for whoever is missing', () => {
    let g = startGame(players(3), words(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(1), step: 0, drawing: mark(1, 0), now: T0 })
    const deadline = running(g).endsAt
    expect(reduce(g, { type: 'tick', now: deadline + GRACE_MS - 1 })).toBe(g)
    g = reduce(g, { type: 'tick', now: deadline + GRACE_MS })
    const r = running(g)
    expect(r.step).toBe(1)
    expect(r.chains.map((c) => c.pages[0])).toEqual([
      { by: id(0), kind: 'draw', drawing: [] },
      { by: id(1), kind: 'draw', drawing: mark(1, 0) },
      { by: id(2), kind: 'draw', drawing: [] },
    ])
  })

  it('shows the next player a blank page as a blank drawing', () => {
    let g = startGame(players(3), words(3), seconds, T0)
    g = reduce(g, { type: 'tick', now: T0 + 90_000 + GRACE_MS })
    expect(taskFor(running(g), id(1))?.show).toEqual({ kind: 'drawing', drawing: [] })
  })
})

describe.each([3, 4, 5, 10])('a whole game with %i players', (n) => {
  it('shows each player the page the previous holder made, and ends after n steps', () => {
    let g = startGame(players(n), words(n), seconds, T0)
    for (let step = 0; step < n; step++) {
      const r = running(g)
      expect(r.step).toBe(step)
      for (let p = 0; p < n; p++) {
        const task = taskFor(r, id(p))!
        expect(task.kind).toBe(step % 2 === 0 ? 'draw' : 'guess')
        // Player p holds chain (p − step) mod n, which player p − 1 held the step before.
        const chain = (((p - step) % n) + n) % n
        expect(task.show).toEqual(
          step === 0 ? { kind: 'word', word: `w${chain}` } : { kind: 'drawing', drawing: mark((p - 1 + n) % n, step - 1) },
        )
      }
      g = submitAll(g, T0 + step)
    }
    expect(g).toMatchObject({ phase: 'review', chain: 0, page: 0 })
    for (const [i, c] of g.chains.entries()) {
      expect(c.pages.map((page) => page.by)).toEqual(Array.from({ length: n }, (_, s) => id((i + s) % n)))
    }
    expect(reduce(g, { type: 'tick', now: T0 * 2 })).toBe(g)
    expect(reduce(g, { type: 'submit', by: id(0), step: n - 1, drawing: [], now: T0 })).toBe(g)
  })
})

describe('review', () => {
  const at = (g: Game) => (g.phase === 'review' ? [g.chain, g.page] : g.phase)

  it('starts on the first chain\'s prompt when the last step ends, also when it ends by the clock', () => {
    expect(at(played(3))).toEqual([0, 0])
    let g = startGame(players(3), words(3), seconds, T0)
    for (let step = 0; step < 3; step++) g = reduce(g, { type: 'tick', now: running(g).endsAt + GRACE_MS })
    expect(at(g)).toEqual([0, 0])
  })

  it('cannot go back from the first page', () => {
    const g = played(3)
    expect(reduce(g, { type: 'prev' })).toBe(g)
  })

  it('goes forward one page at a time and across to the next chain after the last page', () => {
    let g = played(3)
    const seen = [at(g)]
    for (let i = 0; i < 5; i++) seen.push(at((g = reduce(g, { type: 'next' }))))
    // A chain has n + 1 = 4 pages: the prompt, then one per step.
    expect(seen).toEqual([[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [1, 1]])
  })

  it('goes back across a chain boundary to the last page of the chain before', () => {
    let g = played(3)
    for (let i = 0; i < 4; i++) g = reduce(g, { type: 'next' })
    expect(at(g)).toEqual([1, 0])
    g = reduce(g, { type: 'prev' })
    expect(at(g)).toEqual([0, 3])
  })

  it('ends after the last page of the last chain, and can come back from the end', () => {
    let g = played(3)
    for (let i = 0; i < 3 * 4 - 1; i++) g = reduce(g, { type: 'next' })
    expect(at(g)).toEqual([2, 3])
    g = reduce(g, { type: 'next' })
    expect(g.phase).toBe('end')
    expect(reduce(g, { type: 'next' })).toBe(g)
    expect(at(reduce(g, { type: 'prev' }))).toEqual([2, 3])
  })

  it.each([3, 4, 10])('visits every chain and page exactly once in order with %i players, forwards then backwards', (n) => {
    let g = played(n)
    const forward: unknown[] = []
    while (g.phase === 'review') {
      forward.push(at(g))
      g = reduce(g, { type: 'next' })
    }
    expect(g.phase).toBe('end')
    expect(forward).toEqual(Array.from({ length: n * (n + 1) }, (_, i) => [Math.floor(i / (n + 1)), i % (n + 1)]))

    const backward: unknown[] = []
    for (let i = 0; i < forward.length; i++) {
      g = reduce(g, { type: 'prev' })
      backward.push(at(g))
    }
    expect(backward).toEqual([...forward].reverse())
  })

  it('ignores flipping while the steps are still running', () => {
    const running0 = startGame(players(3), words(3), seconds, T0)
    expect(reduce(running0, { type: 'next' })).toBe(running0)
    expect(reduce(running0, { type: 'prev' })).toBe(running0)
  })

  it('shows what each chain holds: the prompt on page 0, then page k - 1 of the chain', () => {
    const n = 4
    const g = played(n)
    for (const [c, chain] of g.chains.entries()) {
      expect(reviewPage(g, c, 0)).toEqual({ kind: 'prompt', by: `p${c}`, word: `w${c}` })
      for (let k = 1; k <= n; k++) {
        const page = chain.pages[k - 1]
        // Step s on chain c was made by player (c + s) mod n, and drawn as mark(player, step) by submitAll.
        const by = (c + k - 1) % n
        expect(reviewPage(g, c, k)).toEqual({ kind: k % 2 === 1 ? 'draw' : 'guess', by: `p${by}`, drawing: page.drawing })
        expect(page.drawing).toEqual(mark(by, k - 1))
      }
    }
  })
})

describe('pickWords', () => {
  it('returns distinct words from the bank', () => {
    const bank = words(12)
    for (let seed = 0; seed < 20; seed++) {
      const picked = pickWords(bank, 10, () => ((seed * 7919) % 97) / 97)
      expect(new Set(picked).size).toBe(10)
      expect(picked.every((w) => bank.includes(w))).toBe(true)
    }
  })

  it('uses every word when asked for all of them', () => {
    expect(pickWords(words(5), 5).sort()).toEqual(words(5))
  })
})
