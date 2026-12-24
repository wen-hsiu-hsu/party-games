import { describe, expect, it } from 'vitest'
import type { Drawing } from './drawing'
import { reduce, slotOf, startGame, startWrite, taskFor, type Game, type GameEvent, type Prompt, type Slot } from './game'
import {
  applyReplica,
  beats,
  eventReplica,
  fullReplica,
  HOLDERS,
  holdersOf,
  HOST_GRACE_MS,
  openRoom,
  pickHost,
  playersOf,
  RANK_MS,
  resume,
  resumeReplica,
  shouldTakeOver,
  silentFor,
  successors,
  takeoverAfter,
  type Holder,
  type HostState,
  type KnownHost,
  type Lineage,
} from './host'
import type { Player, PlayerId } from './player'
import { parseMsg, type ReplicaMsg } from './protocol'

const id = (i: number) => `${i}`.padStart(16, '0') as PlayerId
const players = (n: number): Player[] => Array.from({ length: n }, (_, i) => ({ id: id(i), name: `p${i}`, online: true }))
const prompts = (n: number): Prompt[] => Array.from({ length: n }, (_, i) => ({ kind: 'word', word: `w${i}` }))
const seconds = { draw: 90, guess: 60 }
// A drawing that says who made it and for which step, so a test can tell pages apart.
const mark = (player: number, step: number): Drawing => [{ color: 0, size: 0, erase: false, pts: [player, step] }]
const L = '0123456789abcdef' as Lineage
const M = 'fedcba9876543210' as Lineage
const T0 = 1_000_000
// Connected peers besides the old host: someone to host for.
const PEERS = 1

const announced = (playerId: PlayerId, term: number, extra: Partial<KnownHost> = {}): KnownHost => ({
  term,
  lineage: L,
  openedAt: T0,
  playerId,
  heard: T0,
  ...extra,
})

/** A host's game and the copy a player builds from the replica messages it sends, through JSON as they travel. */
function host(game: Game, term = 0) {
  const state: HostState = { lineage: L, openedAt: T0, term, host: game.players[0].id, lobby: game.players, game }
  let seq = 0
  let holder: Holder | null = null
  const deliver = (msg: ReplicaMsg) => {
    const parsed = parseMsg(JSON.parse(JSON.stringify(msg)))
    if (parsed?.type !== 'replica') throw new Error('replica did not survive the wire')
    holder = applyReplica(holder, parsed)
  }
  deliver(fullReplica(state, seq, T0))
  return {
    get game() {
      return state.game!
    },
    get holder() {
      return holder
    },
    apply(e: GameEvent) {
      const next = reduce(state.game!, e)
      if (next === state.game) return
      state.game = next
      deliver(eventReplica(term, ++seq, e, T0))
    },
  }
}

const submitAll = (g: Game, step: Slot, who: number[], now: number): GameEvent[] =>
  who.map((i) => ({ type: 'submit', by: g.players[i].id, step, drawing: mark(i, step === 'write' ? 99 : step), now }))

describe('beats', () => {
  const a = { ...announced(id(1), 1), peer: 'b' }

  it('lets the higher term of a lineage win, whatever the player ids', () => {
    const old = { ...announced(id(0), 0), peer: 'a' }
    expect(beats(a, old)).toBe(true)
    expect(beats(old, a)).toBe(false)
  })

  it('lets the smaller player id win at the same term, then the smaller peer id', () => {
    const c = { ...announced(id(2), 1), peer: 'a' }
    expect(beats(a, c)).toBe(true)
    expect(beats(c, a)).toBe(false)
    const twin = { ...a, peer: 'c' }
    expect(beats(a, twin)).toBe(true)
    expect(beats(twin, a)).toBe(false)
    expect(beats(a, a)).toBe(false)
  })

  it('keeps a room code for the room opened first, whatever its term; a tie goes to the smaller lineage', () => {
    const other = { ...announced(id(5), 0), lineage: M, openedAt: T0 + 1, peer: 'z' }
    expect(beats(a, other)).toBe(true)
    expect(beats(other, a)).toBe(false)
    const twin = { ...other, openedAt: T0 }
    expect(beats(a, twin)).toBe(true)
    expect(beats(twin, a)).toBe(false)
  })

  // Two pages, a lobby host each, at the same term: each asks `beats` about the other. Exactly one of them stays host.
  it('has two hosts of one term agree on which one steps down, whoever asks', () => {
    for (const [x, y] of [[0, 1], [1, 0], [2, 3], [3, 0]]) {
      const hx = { ...announced(id(x), 2), peer: `p${x}` }
      const hy = { ...announced(id(y), 2), peer: `p${y}` }
      expect([beats(hy, hx), beats(hx, hy)].filter(Boolean)).toHaveLength(1)
    }
  })
})

describe('pickHost', () => {
  it('has no host before anyone announces', () => {
    expect(pickHost(new Map(), T0, T0, null)).toBeNull()
  })

  it('ignores a host of a smaller term: the new host wins over the old one', () => {
    const hosts = new Map([
      ['old', announced(id(0), 0)],
      ['new', announced(id(1), 1)],
    ])
    expect(pickHost(hosts, T0, T0, null)).toBe('new')
    expect(pickHost(hosts, T0, T0, { lineage: L, term: 0 })).toBe('new')
  })

  it('never goes back to an older term of its lineage, even when that host is the only one left', () => {
    const hosts = new Map([['old', announced(id(0), 0)]])
    expect(pickHost(hosts, T0, T0, { lineage: L, term: 1 })).toBeNull()
  })

  it('stops following a host silent for HOST_GRACE_MS', () => {
    const hosts = new Map([['a', announced(id(0), 0)]])
    expect(pickHost(hosts, T0 + HOST_GRACE_MS - 1, T0, null)).toBe('a')
    expect(pickHost(hosts, T0 + HOST_GRACE_MS, T0, null)).toBeNull()
  })

  it('settles two hosts of one term by player id, whatever order they were heard in', () => {
    const b = announced(id(1), 1)
    const c = announced(id(2), 1)
    expect(pickHost(new Map([['c', c], ['b', b]]), T0, T0, null)).toBe('b')
    expect(pickHost(new Map([['b', b], ['c', c]]), T0, T0, null)).toBe('b')
  })

  // A player that is no holder knows no roster, a holder knows its own copy: neither may change who wins.
  it('picks the same of three hosts of one term from every ordering they can be heard in', () => {
    const hosts = [['x', announced(id(2), 1)], ['y', announced(id(0), 1)], ['z', announced(id(1), 1)]] as const
    const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
    for (const o of orders) expect(pickHost(new Map(o.map((i) => hosts[i])), T0, T0, null)).toBe('y')
  })

  it('counts silence from when the page woke up, so a page back from a lock gives its host a whole grace', () => {
    const hosts = new Map([['a', announced(id(0), 0)]])
    const wokeAt = T0 + 60_000
    expect(pickHost(hosts, wokeAt, T0, null)).toBeNull()
    expect(pickHost(hosts, wokeAt, wokeAt, null)).toBe('a')
    expect(pickHost(hosts, wokeAt + HOST_GRACE_MS - 1, wokeAt, null)).toBe('a')
    expect(pickHost(hosts, wokeAt + HOST_GRACE_MS, wokeAt, null)).toBeNull()
  })

  it('joins the room opened first when two rooms drew one code, and stays in its own once it has one', () => {
    const newer = announced(id(7), 0, { lineage: M, openedAt: T0 + 5 })
    const hosts = new Map([
      ['newer', newer],
      ['older', announced(id(0), 0)],
    ])
    expect(pickHost(hosts, T0, T0, null)).toBe('older')
    expect(pickHost(hosts, T0, T0, { lineage: M, term: 0 })).toBe('newer')
  })
})

describe('who takes over', () => {
  const state = (list: Player[], oldHost = list[0].id): Holder => ({
    state: { lineage: L, openedAt: T0, term: 0, host: oldHost, lobby: list, game: null },
    seq: 0,
  })

  it('goes down the roster from the old host, skipping it and whoever is offline', () => {
    const list = players(5).map((p, i) => (i === 1 || i === 3 ? { ...p, online: false } : p))
    expect(successors(list, id(0))).toEqual([id(2), id(4)])
    expect(successors(list, id(2))).toEqual([id(0), id(4)])
  })

  it('waits the grace, then RANK_MS more for each candidate ahead', () => {
    expect([0, 1, 2].map(takeoverAfter)).toEqual([HOST_GRACE_MS, HOST_GRACE_MS + RANK_MS, HOST_GRACE_MS + 2 * RANK_MS])
    const h = state(players(4).map((p, i) => (i === 1 ? { ...p, online: false } : p)))
    const list = playersOf(h.state)
    // Candidates are p2 (rank 0) and p3 (rank 1); p1 is offline.
    expect(shouldTakeOver(h, list, id(2), HOST_GRACE_MS - 1, PEERS)).toBe(false)
    expect(shouldTakeOver(h, list, id(2), HOST_GRACE_MS, PEERS)).toBe(true)
    expect(shouldTakeOver(h, list, id(3), HOST_GRACE_MS, PEERS)).toBe(false)
    expect(shouldTakeOver(h, list, id(3), HOST_GRACE_MS + RANK_MS, PEERS)).toBe(true)
  })

  it('never picks an offline player or the old host, however long the silence', () => {
    const h = state(players(4).map((p, i) => (i === 1 ? { ...p, online: false } : p)))
    const list = playersOf(h.state)
    expect(shouldTakeOver(h, list, id(1), 10 * 60_000, PEERS)).toBe(false)
    expect(shouldTakeOver(h, list, id(0), 10 * 60_000, PEERS)).toBe(false)
  })

  it('reads the candidates from the game once one runs, not from the lobby', () => {
    const game = startGame(players(3), prompts(3), seconds, T0)
    const h: Holder = { state: { lineage: L, openedAt: T0, term: 0, host: id(0), lobby: [players(1)[0]], game }, seq: 0 }
    expect(playersOf(h.state)).toEqual(game.players)
    expect(shouldTakeOver(h, playersOf(h.state), id(1), HOST_GRACE_MS, PEERS)).toBe(true)
  })

  it('lets only the first HOLDERS candidates take over, whoever is offline ahead of them', () => {
    expect(HOLDERS).toBe(2)
    const list = players(6)
    expect(holdersOf(list, id(0))).toEqual([id(1), id(2)])
    expect(holdersOf(list, id(2))).toEqual([id(0), id(1)])
    const someOffline = list.map((p, i) => (i === 1 ? { ...p, online: false } : p))
    expect(holdersOf(someOffline, id(0))).toEqual([id(2), id(3)])
    const h = state(list)
    for (const third of [3, 4, 5]) expect(shouldTakeOver(h, list, id(third), 10 * 60_000, PEERS)).toBe(false)
    // A holder that left makes room for the next in line, by the newest list and not by an older copy's.
    expect(shouldTakeOver(h, someOffline, id(3), HOST_GRACE_MS + RANK_MS, PEERS)).toBe(true)
    expect(shouldTakeOver(h, list, id(3), HOST_GRACE_MS + RANK_MS, PEERS)).toBe(false)
  })

  it('does not take over with no connected peer besides the old host, however long the silence', () => {
    const h = state(players(4))
    const list = playersOf(h.state)
    expect(shouldTakeOver(h, list, id(1), 10 * 60_000, 0)).toBe(false)
    expect(shouldTakeOver(h, list, id(1), 10 * 60_000, 1)).toBe(true)
  })

  // The clock a page uses is silentFor: from the later of the host's last word and the page's last wake-up.
  it('does not take over within a grace of waking, whatever the host was last heard long ago', () => {
    const h = state(players(4))
    const list = playersOf(h.state)
    const heard = T0
    const wokeAt = T0 + 60_000
    expect(silentFor(wokeAt, heard, wokeAt)).toBe(0)
    for (const now of [wokeAt, wokeAt + HOST_GRACE_MS - 1]) expect(shouldTakeOver(h, list, id(1), silentFor(now, heard, wokeAt), PEERS)).toBe(false)
    expect(shouldTakeOver(h, list, id(1), silentFor(wokeAt + HOST_GRACE_MS, heard, wokeAt), PEERS)).toBe(true)
    // The second in line also waits its RANK_MS after waking, not after the host's last word.
    expect(shouldTakeOver(h, list, id(2), silentFor(wokeAt + HOST_GRACE_MS, heard, wokeAt), PEERS)).toBe(false)
    expect(shouldTakeOver(h, list, id(2), silentFor(wokeAt + HOST_GRACE_MS + RANK_MS, heard, wokeAt), PEERS)).toBe(true)
    // A host heard after waking counts from that word.
    expect(silentFor(wokeAt + 20_000, wokeAt + 15_000, wokeAt)).toBe(5000)
  })
})

describe('applyReplica', () => {
  it('keeps the copy equal to the host\'s game through a whole game, event by event', () => {
    const h = host(startGame(players(4), prompts(4), seconds, T0))
    for (let step = 0; step < 4; step++) {
      for (const e of submitAll(h.game, step, [0, 1, 2, 3], T0 + step)) {
        h.apply(e)
        expect(h.holder?.state.game).toEqual(h.game)
      }
    }
    for (let i = 0; i < 25; i++) h.apply({ type: 'next' })
    expect(h.game.phase).toBe('end')
    expect(h.holder?.state.game).toEqual(h.game)
  })

  it('keeps step with ticks that fill blanks, and with presence', () => {
    const h = host(startGame(players(3), prompts(3), seconds, T0))
    h.apply({ type: 'presence', id: id(2), online: false, now: T0 + 1 })
    h.apply({ type: 'submit', by: id(0), step: 0, drawing: mark(0, 0), now: T0 + 2 })
    h.apply({ type: 'tick', now: T0 + 200_000 })
    expect(h.holder?.state.game).toEqual(h.game)
    expect((h.game as Extract<Game, { phase: 'step' }>).step).toBe(1)
  })

  it('asks for the whole state after a gap, an event of another term, or with no copy yet', () => {
    const game = startGame(players(3), prompts(3), seconds, T0)
    const state: HostState = { lineage: L, openedAt: T0, term: 1, host: id(0), lobby: game.players, game }
    const holder = applyReplica(null, fullReplica(state, 7, T0))!
    expect(holder).toEqual({ state, seq: 7 })
    const tick = { type: 'tick', now: T0 } as const
    expect(applyReplica(holder, eventReplica(1, 8, tick, T0))).toEqual({ state, seq: 8 })
    expect(applyReplica(holder, eventReplica(1, 9, tick, T0))).toBeNull()
    expect(applyReplica(holder, eventReplica(0, 8, tick, T0))).toBeNull()
    expect(applyReplica(holder, eventReplica(2, 8, tick, T0))).toBeNull()
    expect(applyReplica(null, eventReplica(1, 8, tick, T0))).toBeNull()
    const lobby = applyReplica(null, fullReplica({ ...state, game: null }, 7, T0))
    expect(applyReplica(lobby, eventReplica(1, 8, tick, T0))).toBeNull()
  })

  it('rebuilds a takeover from the copy it was taken from, the same as the new host, without the whole state', () => {
    const h = host(startGame(players(4), prompts(4), seconds, T0))
    for (const e of submitAll(h.game, 0, [0, 2], T0 + 1)) h.apply(e)
    const copy = h.holder!
    const me = players(4)[1]
    const msg = resumeReplica(copy, me, T0 + 2, T0 + 12_000, mark(1, 0))
    const wire = parseMsg(JSON.parse(JSON.stringify(msg)))
    if (wire?.type !== 'replica') throw new Error('resume did not survive the wire')
    expect(applyReplica(copy, wire)).toEqual({ state: resume(copy.state, me, T0 + 2, T0 + 12_000, mark(1, 0)), seq: 0 })
    // A copy one event behind, or of another term, cannot rebuild it.
    expect(applyReplica({ ...copy, seq: copy.seq - 1 }, wire)).toBeNull()
    expect(applyReplica({ ...copy, state: { ...copy.state, term: 1 } }, wire)).toBeNull()
    expect(applyReplica(null, wire)).toBeNull()
  })
})

describe('resume', () => {
  const me = players(4)[1]

  it('takes the next term, with itself as host and the old host offline in its seat', () => {
    const h = host(startGame(players(4), prompts(4), seconds, T0), 3)
    const s = resume(h.holder!.state, me, T0, T0 + 20_000, null)
    expect(s.term).toBe(4)
    expect(s.host).toBe(me.id)
    expect(s.lineage).toBe(L)
    expect(s.openedAt).toBe(T0)
    expect(s.game!.players.map((p) => [p.id, p.online])).toEqual([
      [id(0), false],
      [id(1), true],
      [id(2), true],
      [id(3), true],
    ])
  })

  it('pauses the clock: each step gets the time that was left when the old host went quiet', () => {
    const h = host(startGame(players(4), prompts(4), seconds, T0))
    // Last heard 30 s into a 90 s step; taking over 12 s later.
    const s = resume(h.holder!.state, me, T0 + 30_000, T0 + 42_000, null)
    expect((s.game as Extract<Game, { phase: 'step' }>).endsAt).toBe(T0 + 42_000 + 60_000)
    const late = resume(h.holder!.state, me, T0 + 95_000, T0 + 107_000, null)
    expect((late.game as Extract<Game, { phase: 'step' }>).endsAt).toBe(T0 + 107_000)
  })

  it('pauses the write phase too', () => {
    const h = host(startWrite(players(3), seconds, T0))
    const s = resume(h.holder!.state, players(3)[1], T0 + 10_000, T0 + 25_000, null)
    expect((s.game as Extract<Game, { phase: 'write' }>).endsAt).toBe(T0 + 25_000 + 50_000)
  })

  it('puts in its own page that went down with the old host', () => {
    const h = host(startGame(players(4), prompts(4), seconds, T0))
    for (const e of submitAll(h.game, 0, [0, 2, 3], T0 + 1)) h.apply(e)
    const s = resume(h.holder!.state, me, T0 + 2, T0 + 12_000, mark(1, 0))
    const g = s.game as Extract<Game, { phase: 'step' }>
    // Everyone's page is in now, so the step moved on and the next holder sees p1's page.
    expect(g.step).toBe(1)
    expect(taskFor(g, id(2))).toMatchObject({ step: 1, show: { kind: 'drawing', drawing: mark(1, 0) } })
  })

  it('opens a lobby of its own when there was no game yet', () => {
    const s = resume(openRoom(players(1)[0], T0, L), me, T0, T0 + 10_000, null)
    expect(s).toEqual({ lineage: L, openedAt: T0, term: 1, host: me.id, lobby: [me], game: null })
  })

  // The plan: after taking over from a replica, the next step is what the original host would have computed.
  // Hand-written prompts have one step fewer, so 5 players play them to the same step 2 as 4 do in the word bank.
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)
  const begin = (own: boolean, n: number) => {
    if (!own) return host(startGame(players(n), prompts(n), seconds, T0))
    const h = host(startWrite(players(n), seconds, T0))
    for (const e of submitAll(h.game, 'write', range(n), T0)) h.apply(e)
    return h
  }
  describe.each([
    ['bank mode', false, 4],
    ['own prompts', true, 5],
  ])('in %s', (_mode, own, n) => {
    it.each([
      ['mid-step, the old host\'s page already in', [0, 2], 1],
      ['mid-step, a page lost on its way to the old host', [0, 3], 2],
      ['at the very end of a step', [0, 1, 2], 2],
    ])('carries on exactly as the old host would have: %s', (_name, before, lost) => {
      const original = begin(own, n)
      expect((original.game as Extract<Game, { phase: 'step' }>).shift).toBe(own ? 1 : 0)
      for (let step = 0; step < 2; step++) for (const e of submitAll(original.game, step, range(n), T0 + step)) original.apply(e)
      for (const e of submitAll(original.game, 2, before, T0 + 10)) original.apply(e)
      // The old host (p0) goes. p1 takes over from its copy; player `lost` had handed in a page the copy never got.
      let rebuilt = resume(original.holder!.state, players(n)[1], T0 + 10, T0 + 20_000, null).game!
      let reference = reduce(original.game, { type: 'presence', id: id(0), online: false, now: T0 + 20_000 })
      // Everyone else hands in (again) on both; the one whose page was lost resends it to the new host.
      const rest = range(n).filter((i) => i > 0 && (!before.includes(i) || i === lost))
      for (const e of submitAll(reference, 2, rest, T0 + 20_001)) {
        reference = reduce(reference, e)
        rebuilt = reduce(rebuilt, e)
      }
      const next = (g: Game) => g.players.map((p) => taskFor(g as Extract<Game, { phase: 'step' }>, p.id))
      expect((rebuilt as Extract<Game, { phase: 'step' }>).step).toBe(3)
      expect(next(rebuilt).map((t) => t && { ...t, endsAt: 0 })).toEqual(next(reference).map((t) => t && { ...t, endsAt: 0 }))
      expect(rebuilt.players).toEqual(reference.players)
      expect('chains' in rebuilt && rebuilt.chains).toEqual('chains' in reference && reference.chains)
    })
  })

  it('carries on from the write phase of own prompts as the old host would have: the prompts, the shift and the next step', () => {
    const n = 4
    const original = host(startWrite(players(n), seconds, T0))
    for (const e of submitAll(original.game, 'write', [0, 1, 2], T0 + 1)) original.apply(e)
    // The old host goes before the last prompt; p3's phone sends it again to the new host.
    let rebuilt = resume(original.holder!.state, players(n)[1], T0 + 2, T0 + 20_000, null).game!
    let reference = reduce(original.game, { type: 'presence', id: id(0), online: false, now: T0 + 20_000 })
    for (const e of submitAll(reference, 'write', [3], T0 + 20_001)) {
      reference = reduce(reference, e)
      rebuilt = reduce(rebuilt, e)
    }
    const r = rebuilt as Extract<Game, { phase: 'step' }>
    expect(r.phase).toBe('step')
    expect(r.shift).toBe(1)
    // p2 holds chain 1 at step 0 and draws what p1 wrote.
    expect(taskFor(r, id(2))).toMatchObject({ step: 0, total: 3, players: 4, show: { kind: 'drawing', drawing: mark(1, 99) } })
    const next = (g: Game) => g.players.map((p) => taskFor(g as Extract<Game, { phase: 'step' }>, p.id))
    expect(next(rebuilt).map((t) => t && { ...t, endsAt: 0 })).toEqual(next(reference).map((t) => t && { ...t, endsAt: 0 }))
  })
})

describe('the old host coming back', () => {
  it('steps down when it hears the host that took over, and the players ignore it', () => {
    const oldHost = { ...announced(id(0), 0), peer: 'a' }
    const newHost = { ...announced(id(1), 1), peer: 'b' }
    expect(beats(newHost, oldHost)).toBe(true)
    const hosts = new Map([
      ['a', announced(id(0), 0, { heard: T0 + 60_000 })],
      ['b', announced(id(1), 1, { heard: T0 + 60_000 })],
    ])
    expect(pickHost(hosts, T0 + 60_000, T0, { lineage: L, term: 1 })).toBe('b')
  })

  it('gets its own seat back as a player, with the same chain it held', () => {
    const h = host(startGame(players(4), prompts(4), seconds, T0))
    for (const e of submitAll(h.game, 0, [0, 1, 2, 3], T0 + 1)) h.apply(e)
    const before = taskFor(h.game as Extract<Game, { phase: 'step' }>, id(0))
    const s = resume(h.holder!.state, players(4)[1], T0 + 2, T0 + 12_000, null)
    const back = reduce(s.game!, { type: 'presence', id: id(0), online: true, now: T0 + 70_000 }) as Extract<Game, { phase: 'step' }>
    expect(back.players[0]).toEqual({ id: id(0), name: 'p0', online: true })
    expect(taskFor(back, id(0))).toEqual({ ...before, endsAt: back.endsAt })
  })
})

// The plan's second measure: what replicas cost over a 10-player game. Draw pages at T2's 90 s doodle (56.8 KB), guess pages
// at handwriting drawn on the real canvas, one pointer move per frame: a 3-character word (24 strokes, 308 points) came to
// 3,463 bytes and a 10-character sentence (80 strokes, 990 points) to 11,286 bytes, so every guess page here is the larger.
// Every message is counted once per receiver. With a copy for all 9 other players this came to 29.9 MB (bank) and 30.9 MB
// (own prompts, before they had one step fewer; 29.9 MB now), so the replicas go to HOLDERS players only.
describe('replica traffic for 10 players', () => {
  const DRAW_BYTES = 56_800
  const GUESS_BYTES = 11_300
  const LIMIT = 30 * 1024 * 1024
  const n = 10
  const bytes = (msg: unknown) => new TextEncoder().encode(JSON.stringify(msg)).length

  // A drawing whose JSON is `size` bytes or just over, made of 100-point strokes.
  function sized(size: number): Drawing {
    const drawing: Drawing = []
    while (JSON.stringify(drawing).length < size) {
      drawing.push({ color: 1, size: 1, erase: false, pts: Array.from({ length: 200 }, (_, i) => 100 + ((i * 37) % 900)) })
    }
    return drawing
  }

  /** `receivers` players get every replica (the others in the room, or just the holders). */
  function traffic(own: boolean, receivers: number) {
    const list = players(n)
    const draw = sized(DRAW_BYTES)
    const guess = sized(GUESS_BYTES)
    let total = 0
    // The lobby: each hello changes the list, which goes to the receivers already there.
    for (let k = 2; k <= n; k++) {
      const lobby = list.slice(0, k)
      total += bytes(fullReplica({ lineage: L, openedAt: T0, term: 0, host: id(0), lobby, game: null }, 0, T0)) * Math.min(k - 1, receivers)
    }
    let seq = 0
    let game = own ? startWrite(list, seconds, T0) : startGame(list, prompts(n), seconds, T0)
    const state = (): HostState => ({ lineage: L, openedAt: T0, term: 0, host: id(0), lobby: list, game })
    total += bytes(fullReplica(state(), seq, T0)) * receivers
    const send = (e: GameEvent) => {
      const next = reduce(game, e)
      if (next === game) return
      game = next
      total += bytes(eventReplica(0, ++seq, e, T0)) * receivers
    }
    while (game.phase === 'write' || game.phase === 'step') {
      const slot = slotOf(game)
      const page = slot === 'write' || slot % 2 === 1 ? guess : draw
      for (const p of list) send({ type: 'submit', by: p.id, step: slot, drawing: page, now: T0 })
    }
    while (game.phase !== 'end') send({ type: 'next' })
    // A new holder asks for the whole state at the end of the game.
    const burst = bytes(fullReplica(state(), seq, T0))
    return { total, burst }
  }

  it.each([
    ['bank mode', false],
    ['own prompts', true],
  ])('stays under 30 MB in %s with replicas for HOLDERS players', (name, own) => {
    const all = traffic(own, n - 1)
    const { total, burst } = traffic(own, HOLDERS)
    const mb = (b: number) => (b / 1024 / 1024).toFixed(1)
    console.info(`${name}: replicas ${mb(total)} MB to ${HOLDERS} holders over a game (${mb(all.total)} MB to all ${n - 1}); one whole state ${mb(burst)} MB`)
    expect(total).toBeLessThan(LIMIT)
  })
})
