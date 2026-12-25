import { describe, expect, it } from 'vitest'
import type { Drawing } from './drawing'
import {
  GRACE_MS,
  pageCount,
  pickWords,
  reduce,
  reviewPage,
  seated,
  slotOf,
  startGame,
  startWrite,
  submitted,
  taskFor,
  type Game,
  type Prompt,
  type Task,
} from './game'
import type { Player, PlayerId } from './player'

const id = (i: number) => `${i}`.padStart(16, '0') as PlayerId
const players = (n: number): Player[] => Array.from({ length: n }, (_, i) => ({ id: id(i), name: `p${i}`, online: true }))
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`)
const prompts = (n: number): Prompt[] => words(n).map((word) => ({ kind: 'word', word }))
const seconds = { draw: 90, guess: 60 }
// A drawing that says who made it and when, so a test can tell pages apart.
const mark = (player: number, step: number): Drawing => [{ color: 0, size: 0, erase: false, pts: [player, step] }]

const T0 = 1_000_000

function running(g: Game) {
  if (g.phase !== 'step') throw new Error(`expected a running game, got ${g.phase}`)
  return g
}

/** What a player does in a step; the write phase has its own tests. */
function stepTask(g: Game, who: number): Extract<Task, { step: number }> {
  const task = taskFor(running(g), id(who))
  if (!task || task.kind === 'write') throw new Error('expected a step task')
  return task
}

function reviewing(g: Game) {
  if (g.phase !== 'review') throw new Error(`expected a review, got ${g.phase}`)
  return g
}

/** Submits every step of a running game, so it ends on chain 0, page 0 of its review. */
function playOut(g: Game): Game {
  for (let step = 0; g.phase === 'step'; step++) g = submitAll(g, T0 + step)
  reviewing(g)
  return g
}

/** A bank-mode game played to the end. */
const played = (n: number) => playOut(startGame(players(n), prompts(n), seconds, T0))

function submitAll(g: Game, now: number): Game {
  const r = running(g)
  return r.players.reduce<Game>((acc, p, i) => reduce(acc, { type: 'submit', by: p.id, step: r.step, drawing: mark(i, r.step), now }), r)
}

describe('startGame', () => {
  it('gives each player their own word and a draw deadline', () => {
    const g = running(startGame(players(3), prompts(3), seconds, T0))
    expect(g.step).toBe(0)
    expect(g.endsAt).toBe(T0 + 90_000)
    expect(g.chains.map((c) => [c.owner, c.prompt])).toEqual([0, 1, 2].map((i) => [id(i), { kind: 'word', word: `w${i}` }]))
    expect(g.shift).toBe(0)
    expect(taskFor(g, id(1))).toEqual({ kind: 'draw', step: 0, total: 3, players: 3, show: { kind: 'word', word: 'w1' }, sent: false, endsAt: T0 + 90_000 })
  })
})

describe('submit', () => {
  it('advances to a guess step once everyone is in, without waiting for the deadline', () => {
    let g = startGame(players(3), prompts(3), seconds, T0)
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
    let g = startGame(players(3), prompts(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(0), step: 0, drawing: mark(0, 0), now: T0 })
    const again = reduce(g, { type: 'submit', by: id(0), step: 0, drawing: mark(9, 9), now: T0 })
    expect(again).toBe(g)
  })

  it('ignores a submit for another step', () => {
    let g = submitAll(startGame(players(3), prompts(3), seconds, T0), T0)
    expect(running(g).step).toBe(1)
    const late = reduce(g, { type: 'submit', by: id(0), step: 0, drawing: mark(0, 0), now: T0 })
    expect(late).toBe(g)
    g = reduce(g, { type: 'submit', by: id(0), step: 2, drawing: mark(0, 2), now: T0 })
    expect(submitted(running(g))).toEqual([])
  })

  it('ignores a player who is not in the game', () => {
    const g = startGame(players(3), prompts(3), seconds, T0)
    expect(reduce(g, { type: 'submit', by: id(7), step: 0, drawing: [], now: T0 })).toBe(g)
  })
})

describe('tick', () => {
  it('waits out the grace period after the deadline, then fills blanks for whoever is missing', () => {
    let g = startGame(players(3), prompts(3), seconds, T0)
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
    let g = startGame(players(3), prompts(3), seconds, T0)
    g = reduce(g, { type: 'tick', now: T0 + 90_000 + GRACE_MS })
    expect(stepTask(g, 1).show).toEqual({ kind: 'drawing', drawing: [] })
  })
})

describe.each([3, 4, 5, 10])('a whole game with %i players', (n) => {
  it('shows each player the page the previous holder made, and ends after n steps', () => {
    let g = startGame(players(n), prompts(n), seconds, T0)
    for (let step = 0; step < n; step++) {
      const r = running(g)
      expect(r.step).toBe(step)
      for (let p = 0; p < n; p++) {
        const task = stepTask(r, p)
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
    for (const [i, c] of reviewing(g).chains.entries()) {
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
    let g = startGame(players(3), prompts(3), seconds, T0)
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
    const running0 = startGame(players(3), prompts(3), seconds, T0)
    expect(reduce(running0, { type: 'next' })).toBe(running0)
    expect(reduce(running0, { type: 'prev' })).toBe(running0)
  })

  it('shows what each chain holds: the prompt on page 0, then page k - 1 of the chain', () => {
    const n = 4
    const g = reviewing(played(n))
    for (const [c, chain] of g.chains.entries()) {
      expect(reviewPage(g, c, 0)).toEqual({ kind: 'prompt', by: `p${c}`, prompt: { kind: 'word', word: `w${c}` } })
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

/** The prompt player `i` writes in the write phase; step -1 never collides with a step's `mark`. */
const written = (i: number): Drawing => mark(i, -1)
const hand = (drawing: Drawing): Prompt => ({ kind: 'hand', drawing })

function writing(g: Game) {
  if (g.phase !== 'write') throw new Error(`expected the write phase, got ${g.phase}`)
  return g
}

function writeAll(g: Game, now: number): Game {
  const w = writing(g)
  return w.players.reduce<Game>((acc, p, i) => reduce(acc, { type: 'submit', by: p.id, step: 'write', drawing: written(i), now }), w)
}

describe('write phase', () => {
  it('starts with nobody in and a deadline as long as a guess step', () => {
    const g = writing(startWrite(players(3), seconds, T0))
    expect(g.endsAt).toBe(T0 + 60_000)
    expect(g.written).toEqual([null, null, null])
    expect(submitted(g)).toEqual([])
    expect(slotOf(g)).toBe('write')
  })

  it('asks every player to write, with the time left and how many are playing', () => {
    const g = writing(startWrite(players(4), seconds, T0))
    for (let p = 0; p < 4; p++) expect(taskFor(g, id(p))).toEqual({ kind: 'write', players: 4, sent: false, endsAt: T0 + 60_000 })
    expect(taskFor(g, id(9))).toBeNull()
  })

  it('keeps each prompt and says who is in', () => {
    let g = startWrite(players(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(2), step: 'write', drawing: written(2), now: T0 + 1 })
    g = reduce(g, { type: 'submit', by: id(0), step: 'write', drawing: written(0), now: T0 + 2 })
    expect(writing(g).written).toEqual([written(0), null, written(2)])
    expect(submitted(writing(g))).toEqual([id(0), id(2)])
  })

  it('counts a second submit once and keeps the first prompt', () => {
    let g = startWrite(players(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(0), step: 'write', drawing: written(0), now: T0 })
    expect(reduce(g, { type: 'submit', by: id(0), step: 'write', drawing: mark(9, 9), now: T0 + 5 })).toBe(g)
  })

  it('keeps a prompt that is blank on purpose and does not let it be written over', () => {
    let g = startWrite(players(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(1), step: 'write', drawing: [], now: T0 })
    expect(writing(g).written[1]).toEqual([])
    expect(reduce(g, { type: 'submit', by: id(1), step: 'write', drawing: written(1), now: T0 })).toBe(g)
  })

  it('ignores a submit for a step while players are still writing, and a player who is not in the game', () => {
    const g = startWrite(players(3), seconds, T0)
    expect(reduce(g, { type: 'submit', by: id(0), step: 0, drawing: mark(0, 0), now: T0 })).toBe(g)
    expect(reduce(g, { type: 'submit', by: id(7), step: 'write', drawing: [], now: T0 })).toBe(g)
  })

  it('ignores a late write submit once step 0 has started', () => {
    const g = writeAll(startWrite(players(3), seconds, T0), T0)
    expect(running(g).step).toBe(0)
    expect(reduce(g, { type: 'submit', by: id(0), step: 'write', drawing: mark(9, 9), now: T0 + 1 })).toBe(g)
    // Step 0 itself still takes its own submits.
    expect(submitted(running(reduce(g, { type: 'submit', by: id(0), step: 0, drawing: mark(0, 0), now: T0 + 1 })))).toEqual([id(0)])
  })

  it('ignores flipping while players are writing', () => {
    const g = startWrite(players(3), seconds, T0)
    expect(reduce(g, { type: 'next' })).toBe(g)
    expect(reduce(g, { type: 'prev' })).toBe(g)
  })

  it('starts step 0 as soon as everyone is in, without waiting for the deadline', () => {
    let g = startWrite(players(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(0), step: 'write', drawing: written(0), now: T0 + 1 })
    g = reduce(g, { type: 'submit', by: id(1), step: 'write', drawing: written(1), now: T0 + 2 })
    expect(g.phase).toBe('write')
    g = reduce(g, { type: 'submit', by: id(2), step: 'write', drawing: written(2), now: T0 + 3 })
    const r = running(g)
    expect(r.step).toBe(0)
    expect(r.endsAt).toBe(T0 + 3 + 90_000)
    expect(submitted(r)).toEqual([])
  })

  it('waits out the grace period after the deadline, then writes a blank prompt for whoever is missing', () => {
    let g = startWrite(players(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(1), step: 'write', drawing: written(1), now: T0 })
    const deadline = writing(g).endsAt
    expect(reduce(g, { type: 'tick', now: deadline + GRACE_MS - 1 })).toBe(g)
    const r = running(reduce(g, { type: 'tick', now: deadline + GRACE_MS }))
    expect(r.step).toBe(0)
    expect(r.chains.map((c) => c.prompt)).toEqual([hand([]), hand(written(1)), hand([])])
  })

  it('plays on to the review when a player writes nothing, and that chain starts from a blank prompt', () => {
    let g = startWrite(players(3), seconds, T0)
    for (const i of [0, 1]) g = reduce(g, { type: 'submit', by: id(i), step: 'write', drawing: written(i), now: T0 })
    g = reduce(g, { type: 'tick', now: writing(g).endsAt + GRACE_MS })
    // The silent player's chain goes to the next player, who is shown a blank picture.
    expect(stepTask(g, 0).show).toEqual({ kind: 'drawing', drawing: [] })
    const done = reviewing(playOut(g))
    expect(reviewPage(done, 2, 0)).toEqual({ kind: 'prompt', by: 'p2', prompt: hand([]) })
    expect(reviewPage(done, 0, 0)).toEqual({ kind: 'prompt', by: 'p0', prompt: hand(written(0)) })
    expect(done.chains[2].pages).toHaveLength(2)
  })

  it('has a blank prompt for everyone when nobody writes, and still plays', () => {
    let g = startWrite(players(3), seconds, T0)
    g = reduce(g, { type: 'tick', now: writing(g).endsAt + GRACE_MS })
    expect(running(g).chains.map((c) => c.prompt)).toEqual([hand([]), hand([]), hand([])])
    expect(playOut(g).phase).toBe('review')
  })

  it.each([3, 5])('leaves into the game startGame makes of the same hand prompts, with the shift, %i players', (n) => {
    const drawings = Array.from({ length: n }, (_, i) => written(i))
    const started = startGame(players(n), drawings.map(hand), seconds, T0 + 7)
    expect(running(started).shift).toBe(1)
    expect(writeAll(startWrite(players(n), seconds, T0), T0 + 7)).toEqual(started)
    // By the clock: nobody wrote, then compared with startGame on blank prompts at the same moment.
    const quiet = startWrite(players(n), seconds, T0)
    const at = writing(quiet).endsAt + GRACE_MS
    expect(reduce(quiet, { type: 'tick', now: at })).toEqual(startGame(players(n), drawings.map(() => hand([])), seconds, at))
  })
})

describe.each([3, 5])('a whole self-prompt game with %i players', (n) => {
  it('shows each player what the previous player wrote, then what the previous holder made, and ends after n - 1 steps', () => {
    let g = startWrite(players(n), seconds, T0)
    for (let p = 0; p < n; p++) {
      expect(taskFor(writing(g), id(p))).toEqual({ kind: 'write', players: n, sent: false, endsAt: T0 + 60_000 })
      g = reduce(g, { type: 'submit', by: id(p), step: 'write', drawing: written(p), now: T0 + p })
      if (p < n - 1) expect(submitted(writing(g))).toHaveLength(p + 1)
    }
    for (let step = 0; step < n - 1; step++) {
      const r = running(g)
      expect(r.step).toBe(step)
      for (let p = 0; p < n; p++) {
        const task = stepTask(r, p)
        expect(task.kind).toBe(step % 2 === 0 ? 'draw' : 'guess')
        expect(task).toMatchObject({ step, total: n - 1, players: n })
        // Player p holds chain (p − step − 1) mod n. Step 0 shows what that chain's owner wrote; later steps what player p − 1 made.
        const chain = (((p - step - 1) % n) + n) % n
        expect(task.show).toEqual({
          kind: 'drawing',
          drawing: step === 0 ? written(chain) : mark((p - 1 + n) % n, step - 1),
        })
        expect(chain).not.toBe(p)
      }
      g = submitAll(g, T0 + step)
    }
    const done = reviewing(g)
    for (let c = 0; c < n; c++) {
      expect(reviewPage(done, c, 0)).toEqual({ kind: 'prompt', by: `p${c}`, prompt: hand(written(c)) })
      // Step s of chain c is made by player c + s + 1, so the writer is the one player the chain does not visit again.
      expect(done.chains[c].pages.map((page) => page.by)).toEqual(Array.from({ length: n - 1 }, (_, s) => id((c + s + 1) % n)))
      expect(pageCount(done)).toBe(n)
    }
    expect(reduce(g, { type: 'tick', now: T0 * 2 })).toBe(g)
    expect(reduce(g, { type: 'submit', by: id(0), step: n - 1, drawing: [], now: T0 })).toBe(g)
  })

  it('goes on to the review when the clock runs out of the last step', () => {
    let g: Game = writeAll(startWrite(players(n), seconds, T0), T0)
    for (let step = 0; step < n - 1; step++) g = reduce(g, { type: 'tick', now: running(g).endsAt + GRACE_MS })
    expect(g).toMatchObject({ phase: 'review', chain: 0, page: 0 })
  })
})

describe.each(Array.from({ length: 8 }, (_, i) => i + 3))('a self-prompt game with %i players', (n) => {
  it('passes every chain through every player once, the writer first, and never hands anyone their own chain', () => {
    const done = reviewing(playOut(writeAll(startWrite(players(n), seconds, T0), T0)))
    for (const [c, chain] of done.chains.entries()) {
      const holders = chain.pages.map((page) => page.by)
      expect(holders).toHaveLength(n - 1)
      expect(holders).not.toContain(id(c))
      expect(new Set([id(c), ...holders]).size).toBe(n)
      expect(holders[0]).toBe(id((c + 1) % n))
    }
  })

  it('has every player hold a different chain at every step, never their own, and the next player has step 0 of chain i', () => {
    let g = writeAll(startWrite(players(n), seconds, T0), T0)
    for (let step = 0; step < n - 1; step++) {
      const chainOfPlayer = players(n).map((p, i) => {
        // Hand in as this player alone; the chain that gained a page is the one they hold.
        const before = running(g)
        const after = running(reduce(before, { type: 'submit', by: p.id, step, drawing: mark(i, step), now: T0 }))
        return after.chains.findIndex((c, k) => c.pages.length > before.chains[k].pages.length)
      })
      expect(new Set(chainOfPlayer).size).toBe(n)
      chainOfPlayer.forEach((chain, player) => expect(chain).not.toBe(player))
      if (step === 0) chainOfPlayer.forEach((chain, player) => expect(player).toBe((chain + 1) % n))
      g = submitAll(g, T0 + step)
    }
  })

  it('flips through n pages per chain, forwards then backwards', () => {
    let g: Game = playOut(writeAll(startWrite(players(n), seconds, T0), T0))
    const at = (x: Game) => (x.phase === 'review' ? [x.chain, x.page] : x.phase)
    const forward: unknown[] = []
    while (g.phase === 'review') {
      forward.push(at(g))
      g = reduce(g, { type: 'next' })
    }
    expect(g.phase).toBe('end')
    expect(forward).toEqual(Array.from({ length: n * n }, (_, i) => [Math.floor(i / n), i % n]))
    const backward: unknown[] = []
    for (let i = 0; i < forward.length; i++) {
      g = reduce(g, { type: 'prev' })
      backward.push(at(g))
    }
    expect(backward).toEqual([...forward].reverse())
  })
})

describe('review of a self-prompt game with 3 players', () => {
  const at = (g: Game) => (g.phase === 'review' ? [g.chain, g.page] : g.phase)
  const done = () => playOut(writeAll(startWrite(players(3), seconds, T0), T0))

  it('has 3 pages per chain, the prompt and two steps', () => {
    expect(pageCount(reviewing(done()))).toBe(3)
  })

  it('crosses to the next chain after page 2, and back to page 2 of the chain before', () => {
    let g: Game = done()
    const seen = [at(g)]
    for (let i = 0; i < 4; i++) seen.push(at((g = reduce(g, { type: 'next' }))))
    expect(seen).toEqual([[0, 0], [0, 1], [0, 2], [1, 0], [1, 1]])
    for (let i = 0; i < 2; i++) g = reduce(g, { type: 'prev' })
    expect(at(g)).toEqual([0, 2])
  })

  it('ends after page 2 of the last chain, and comes back to it', () => {
    let g: Game = done()
    for (let i = 0; i < 3 * 3 - 1; i++) g = reduce(g, { type: 'next' })
    expect(at(g)).toEqual([2, 2])
    g = reduce(g, { type: 'next' })
    expect(g.phase).toBe('end')
    expect(at(reduce(g, { type: 'prev' }))).toEqual([2, 2])
  })
})

const presence = (g: Game, who: number, online: boolean, now = T0): Game => reduce(g, { type: 'presence', id: id(who), online, now })
const submit = (g: Game, who: number, now = T0): Game =>
  reduce(g, { type: 'submit', by: id(who), step: running(g).step, drawing: mark(who, running(g).step), now })
const flags = (g: Game) => g.players.map((p) => p.online)

describe('an offline player', () => {
  it('keeps the seat and is marked, and a repeated or unknown presence changes nothing', () => {
    const g = startGame(players(3), prompts(3), seconds, T0)
    const gone = presence(g, 1, false)
    expect(flags(gone)).toEqual([true, false, true])
    expect(gone.players.map((p) => p.name)).toEqual(['p0', 'p1', 'p2'])
    expect(presence(gone, 1, false)).toBe(gone)
    expect(presence(g, 1, true)).toBe(g)
    expect(presence(g, 9, false)).toBe(g)
    expect(flags(presence(gone, 1, true))).toEqual([true, true, true])
  })

  it('does not block the step: everyone online handing in is enough, and the offline page is blank', () => {
    let g = presence(startGame(players(4), prompts(4), seconds, T0), 3, false)
    for (const who of [0, 1]) g = submit(g, who, T0 + who)
    expect(running(g).step).toBe(0)
    g = submit(g, 2, T0 + 5)
    const r = running(g)
    // The step moved on at once, long before the deadline, and nobody was waited for past the online players.
    expect(r.step).toBe(1)
    expect(r.endsAt).toBe(T0 + 5 + 60_000)
    expect(r.chains[3].pages).toEqual([{ by: id(3), kind: 'draw', drawing: [] }])
    expect(r.chains.map((c) => c.pages.length)).toEqual([1, 1, 1, 1])
    expect(submitted(r)).toEqual([])
    // Chain 3 goes on to player 0 at step 1, who is shown the blank page.
    expect(stepTask(r, 0).show).toEqual({ kind: 'drawing', drawing: [] })
  })

  it('can be the one whose leaving completes the step', () => {
    let g = startGame(players(3), prompts(3), seconds, T0)
    for (const who of [0, 1]) g = submit(g, who)
    expect(running(g).step).toBe(0)
    g = presence(g, 2, false, T0 + 9)
    const r = running(g)
    expect(r.step).toBe(1)
    expect(r.endsAt).toBe(T0 + 9 + 60_000)
    expect(r.chains[2].pages).toEqual([{ by: id(2), kind: 'draw', drawing: [] }])
  })

  it('is still waited for while they are online, and an online player who has not handed in still blocks', () => {
    let g = startGame(players(4), prompts(4), seconds, T0)
    g = presence(g, 3, false)
    for (const who of [0, 1]) g = submit(g, who)
    expect(running(g).step).toBe(0)
    g = presence(g, 3, true)
    g = presence(g, 2, false)
    // Player 3 is back and has not handed in; only player 2 is gone.
    expect(running(g).step).toBe(0)
    g = submit(g, 3)
    expect(running(g).step).toBe(1)
  })

  it('still ends a step by the clock for an online player who does nothing', () => {
    let g = presence(startGame(players(3), prompts(3), seconds, T0), 2, false)
    g = submit(g, 0)
    const deadline = running(g).endsAt
    expect(reduce(g, { type: 'tick', now: deadline + GRACE_MS - 1 })).toBe(g)
    g = reduce(g, { type: 'tick', now: deadline + GRACE_MS })
    expect(running(g).chains.map((c) => c.pages[0].drawing)).toEqual([mark(0, 0), [], []])
  })

  it.each([3, 4, 5])('plays a whole game of %i players to the review with one player offline throughout', (n) => {
    let g = presence(startGame(players(n), prompts(n), seconds, T0), 1, false)
    for (let step = 0; step < n; step++) {
      expect(running(g).step).toBe(step)
      for (let who = 0; who < n; who++) if (who !== 1) g = submit(g, who, T0 + step)
    }
    const done = reviewing(g)
    expect(done.chains.every((c) => c.pages.length === n)).toBe(true)
    const pagesOf = (who: number) => done.chains.flatMap((c) => c.pages.filter((page) => page.by === id(who)))
    expect(pagesOf(1)).toHaveLength(n)
    expect(pagesOf(1).every((page) => page.drawing.length === 0)).toBe(true)
    expect(pagesOf(0).every((page) => page.drawing.length > 0)).toBe(true)
    expect(flags(done)[1]).toBe(false)
  })

  it.each([3, 5])('plays a whole self-prompt game of %i players with one player offline throughout, to n - 1 steps', (n) => {
    let g = presence(startWrite(players(n), seconds, T0), 1, false)
    for (let who = 0; who < n; who++) if (who !== 1) g = reduce(g, { type: 'submit', by: id(who), step: 'write', drawing: written(who), now: T0 })
    expect(running(g).shift).toBe(1)
    // The offline player's prompt is blank, and the next player is shown it.
    expect(stepTask(g, 2).show).toEqual({ kind: 'drawing', drawing: [] })
    for (let step = 0; step < n - 1; step++) {
      expect(running(g).step).toBe(step)
      for (let who = 0; who < n; who++) if (who !== 1) g = submit(g, who, T0 + step)
    }
    const done = reviewing(g)
    expect(done.chains.map((c) => c.pages.length)).toEqual(Array.from({ length: n }, () => n - 1))
    expect(done.chains[1].prompt).toEqual(hand([]))
    // Player 1 holds every chain but their own once, and every page of theirs is blank.
    const theirs = done.chains.flatMap((c) => c.pages.filter((page) => page.by === id(1)))
    expect(theirs).toHaveLength(n - 1)
    expect(theirs.every((page) => page.drawing.length === 0)).toBe(true)
  })

  it('does not block the write phase either, and writes a blank prompt for them', () => {
    let g = presence(startWrite(players(3), seconds, T0), 2, false)
    g = reduce(g, { type: 'submit', by: id(0), step: 'write', drawing: written(0), now: T0 + 1 })
    expect(g.phase).toBe('write')
    g = reduce(g, { type: 'submit', by: id(1), step: 'write', drawing: written(1), now: T0 + 2 })
    const r = running(g)
    expect(r.step).toBe(0)
    expect(r.endsAt).toBe(T0 + 2 + 90_000)
    expect(r.chains.map((c) => c.prompt)).toEqual([hand(written(0)), hand(written(1)), hand([])])
    expect(flags(r)).toEqual([true, true, false])
  })

  it('can complete the write phase by leaving', () => {
    let g = startWrite(players(3), seconds, T0)
    for (const who of [0, 1]) g = reduce(g, { type: 'submit', by: id(who), step: 'write', drawing: written(who), now: T0 })
    g = presence(g, 2, false, T0 + 4)
    expect(running(g).step).toBe(0)
    expect(running(g).chains[2].prompt).toEqual(hand([]))
  })

  it('is marked in a review and at the end without moving it', () => {
    const g = played(3)
    const gone = presence(g, 2, false)
    expect(reviewing(gone)).toMatchObject({ chain: 0, page: 0 })
    expect(flags(gone)).toEqual([true, true, false])
    let end: Game = gone
    while (end.phase === 'review') end = reduce(end, { type: 'next' })
    expect(end.phase).toBe('end')
    expect(flags(presence(end, 2, true))).toEqual([true, true, true])
  })
})

describe('a player who comes back', () => {
  it('gets the step the game is on, with the same deadline, and can still hand in', () => {
    let g = startGame(players(3), prompts(3), seconds, T0)
    g = presence(g, 1, false, T0 + 10)
    g = presence(g, 1, true, T0 + 20)
    // The deadline did not move, so the phone's time left is the deadline minus now, whenever it asks.
    expect(stepTask(g, 1)).toEqual({ kind: 'draw', step: 0, total: 3, players: 3, show: { kind: 'word', word: 'w1' }, sent: false, endsAt: T0 + 90_000 })
    g = submit(g, 1, T0 + 30)
    expect(submitted(running(g))).toEqual([id(1)])
  })

  it('sees 已送出 when the host already has their page', () => {
    let g = startGame(players(3), prompts(3), seconds, T0)
    g = submit(g, 1)
    g = presence(presence(g, 1, false), 1, true)
    expect(stepTask(g, 1)).toMatchObject({ step: 0, sent: true, endsAt: T0 + 90_000 })
    expect(stepTask(g, 0).sent).toBe(false)
    // A second submit from the returning phone changes nothing.
    expect(submit(g, 1, T0 + 5)).toBe(g)
  })

  it('sees 已送出 for the write phase too', () => {
    let g = startWrite(players(3), seconds, T0)
    g = reduce(g, { type: 'submit', by: id(1), step: 'write', drawing: written(1), now: T0 })
    g = presence(presence(g, 1, false), 1, true)
    expect(taskFor(writing(g), id(1))).toEqual({ kind: 'write', players: 3, sent: true, endsAt: T0 + 60_000 })
    expect(taskFor(writing(g), id(0))).toMatchObject({ sent: false })
  })

  it('gets the next step, with its own deadline and what the previous holder made, if the game moved on without them', () => {
    let g = presence(startGame(players(3), prompts(3), seconds, T0), 2, false)
    for (const who of [0, 1]) g = submit(g, who, T0 + 40_000)
    expect(running(g).step).toBe(1)
    g = presence(g, 2, true, T0 + 45_000)
    // Player 2 holds chain 1 at step 1: the page player 1 drew at step 0.
    expect(stepTask(g, 2)).toEqual({
      kind: 'guess',
      step: 1,
      total: 3,
      players: 3,
      show: { kind: 'drawing', drawing: mark(1, 0) },
      sent: false,
      endsAt: T0 + 40_000 + 60_000,
    })
    // Their page for the step they missed is the blank one the host filled in, and it stays.
    expect(running(g).chains[2].pages[0]).toEqual({ by: id(2), kind: 'draw', drawing: [] })
    expect(submit(presence(g, 2, true), 2, T0 + 46_000)).not.toBe(g)
  })

  it('goes back into the review at the page the host is on', () => {
    let g = played(3)
    g = reduce(reduce(g, { type: 'next' }), { type: 'next' })
    g = presence(presence(g, 1, false), 1, true)
    expect(reviewing(g)).toMatchObject({ chain: 0, page: 2 })
    expect(flags(g)).toEqual([true, true, true])
  })
})

describe('a stranger', () => {
  const stranger = id(9)

  it('has no seat in any phase of the game', () => {
    const w = startWrite(players(3), seconds, T0)
    const s = startGame(players(3), prompts(3), seconds, T0)
    const rev = played(3)
    let end: Game = rev
    while (end.phase === 'review') end = reduce(end, { type: 'next' })
    for (const g of [w, s, rev, end]) {
      expect(seated(g, stranger)).toBe(false)
      for (let p = 0; p < 3; p++) expect(seated(g, id(p))).toBe(true)
    }
  })

  it('is given no task, and cannot change the game by saying they are online', () => {
    const w = startWrite(players(3), seconds, T0)
    const s = startGame(players(3), prompts(3), seconds, T0)
    expect(taskFor(writing(w), stranger)).toBeNull()
    expect(taskFor(running(s), stranger)).toBeNull()
    expect(presence(w, 9, true)).toBe(w)
    expect(presence(s, 9, true)).toBe(s)
    expect(presence(played(3), 9, false)).toBeTruthy()
    expect(flags(presence(played(3), 9, false))).toEqual([true, true, true])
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
