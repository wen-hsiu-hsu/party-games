import { describe, expect, it } from 'vitest'
import { reduce, startGame, startWrite, type Game } from './game'
import type { HostState, Lineage } from './host'
import { MAX_NAME, MAX_PLAYERS, type Player, type PlayerId } from './player'
import { parseMsg } from './protocol'

const pid = (n: number) => n.toString(16).padStart(16, '0') as PlayerId
const wire = (n: number, name = `p${n}`, online = true) => ({ id: pid(n), name, online })
const crowd = (n: number) => Array.from({ length: n }, (_, i) => wire(i))

const lineage = '0123456789abcdef' as Lineage
const host = { type: 'host', term: 0, lineage, openedAt: 1_700_000_000_000, playerId: pid(1), at: 1_700_000_000_500 }

describe('parseMsg', () => {
  it('accepts a host announcement', () => {
    expect(parseMsg(host)).toEqual(host)
  })

  it('drops fields it does not know', () => {
    expect(parseMsg({ ...host, term: 2, extra: 'x' })).toEqual({ ...host, term: 2 })
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'host'],
    ['a number', 7],
    ['an array', ['host', 0, 1]],
    ['an empty object', {}],
    ['an unknown type', { ...host, type: 'nope' }],
    ['a host message with a hello body', { type: 'host', playerId: pid(1), name: 'a' }],
    ['a missing type', { ...host, type: undefined }],
    ['a missing term', { ...host, term: undefined }],
    ['a missing openedAt', { ...host, openedAt: undefined }],
    ['a missing clock', { ...host, at: undefined }],
    ['a missing lineage', { ...host, lineage: undefined }],
    ['a short lineage', { ...host, lineage: '0123' }],
    ['an uppercase lineage', { ...host, lineage: '0123456789ABCDEF' }],
    ['a missing player id', { ...host, playerId: undefined }],
    ['a bad player id', { ...host, playerId: 'host' }],
    ['a NaN term', { ...host, term: NaN }],
    ['an infinite openedAt', { ...host, openedAt: Infinity }],
    ['a negative term', { ...host, term: -1 }],
    ['a negative openedAt', { ...host, openedAt: -1 }],
    ['a fractional term', { ...host, term: 0.5 }],
    ['a fractional openedAt', { ...host, openedAt: 1.5 }],
    ['a string term', { ...host, term: '0' }],
  ])('returns null for %s', (_name, raw) => {
    expect(parseMsg(raw)).toBeNull()
  })
})

describe('hello', () => {
  it('accepts a player id and a name', () => {
    expect(parseMsg({ type: 'hello', playerId: pid(1), name: '小明' })).toEqual({
      type: 'hello',
      playerId: pid(1),
      name: '小明',
    })
  })

  it('stores the cleaned name', () => {
    expect(parseMsg({ type: 'hello', playerId: pid(1), name: '  小明  ' })).toMatchObject({ name: '小明' })
  })

  it('cuts an over-long name instead of rejecting it', () => {
    const msg = parseMsg({ type: 'hello', playerId: pid(1), name: '😀'.repeat(40) })
    expect(msg).toMatchObject({ type: 'hello', name: '😀'.repeat(MAX_NAME) })
  })

  it('drops fields it does not know', () => {
    expect(parseMsg({ type: 'hello', playerId: pid(1), name: 'a', admin: true })).toEqual({
      type: 'hello',
      playerId: pid(1),
      name: 'a',
    })
  })

  it.each([
    ['a missing id', { type: 'hello', name: 'a' }],
    ['a short id', { type: 'hello', playerId: 'abc', name: 'a' }],
    ['an uppercase id', { type: 'hello', playerId: 'ABCDEF0123456789', name: 'a' }],
    ['a numeric id', { type: 'hello', playerId: 1234567890123456, name: 'a' }],
    ['a missing name', { type: 'hello', playerId: pid(1) }],
    ['a blank name', { type: 'hello', playerId: pid(1), name: '   ' }],
    ['an empty name', { type: 'hello', playerId: pid(1), name: '' }],
    ['a numeric name', { type: 'hello', playerId: pid(1), name: 7 }],
  ])('returns null for %s', (_name, raw) => {
    expect(parseMsg(raw)).toBeNull()
  })
})

describe('roster', () => {
  it('accepts one to ten players and keeps their order', () => {
    const players: Player[] = crowd(3)
    expect(parseMsg({ type: 'roster', term: 0, players })).toEqual({ type: 'roster', term: 0, players })
    expect(parseMsg({ type: 'roster', term: 4, players: crowd(1) })).toMatchObject({ term: 4 })
    expect(parseMsg({ type: 'roster', term: 0, players: crowd(MAX_PLAYERS) })).not.toBeNull()
  })

  it('cleans every name and drops fields it does not know', () => {
    const msg = parseMsg({ type: 'roster', term: 0, players: [{ ...wire(1, '  a  '), extra: 1 }] })
    expect(msg).toEqual({ type: 'roster', term: 0, players: [{ id: pid(1), name: 'a', online: true }] })
  })

  it('cuts an over-long name', () => {
    const msg = parseMsg({ type: 'roster', term: 0, players: [wire(1, '一二三四五六七八九十甲乙丙丁')] })
    expect(msg).toMatchObject({ players: [{ name: '一二三四五六七八九十甲乙' }] })
  })

  it.each([
    ['no players', { type: 'roster', term: 0, players: [] }],
    ['eleven players', { type: 'roster', term: 0, players: crowd(MAX_PLAYERS + 1) }],
    ['players that is not an array', { type: 'roster', term: 0, players: wire(1) }],
    ['a missing players', { type: 'roster', term: 0 }],
    ['a missing term', { type: 'roster', players: crowd(2) }],
    ['a negative term', { type: 'roster', term: -1, players: crowd(2) }],
    ['one bad id among good players', { type: 'roster', term: 0, players: [wire(1), { id: 'x', name: 'b' }] }],
    ['one blank name among good players', { type: 'roster', term: 0, players: [wire(1), wire(2, ' ')] }],
    ['a null entry', { type: 'roster', term: 0, players: [wire(1), null] }],
    ['a string entry', { type: 'roster', term: 0, players: ['bob'] }],
    ['a player without the online flag', { type: 'roster', term: 0, players: [wire(1), { id: pid(2), name: 'b' }] }],
    ['a player with a string online flag', { type: 'roster', term: 0, players: [{ ...wire(1), online: 'no' }] }],
  ])('returns null for %s', (_name, raw) => {
    expect(parseMsg(raw)).toBeNull()
  })
})

describe('full', () => {
  it('accepts a term', () => {
    expect(parseMsg({ type: 'full', term: 0 })).toEqual({ type: 'full', term: 0 })
  })

  it.each([
    ['a missing term', { type: 'full' }],
    ['a fractional term', { type: 'full', term: 0.5 }],
    ['a string term', { type: 'full', term: '0' }],
  ])('returns null for %s', (_name, raw) => {
    expect(parseMsg(raw)).toBeNull()
  })
})

describe('seats mid-game', () => {
  it('keeps the online flag of every player, offline ones included, in order', () => {
    const players = [wire(0), wire(1, 'p1', false), wire(2)]
    expect(parseMsg({ type: 'roster', term: 0, players })).toEqual({ type: 'roster', term: 0, players })
  })

  it('says a hello is from someone online, whatever else the sender claims', () => {
    expect(parseMsg({ type: 'hello', playerId: pid(1), name: 'a', online: false })).toEqual({ type: 'hello', playerId: pid(1), name: 'a' })
  })
})

describe('started', () => {
  it('accepts a term', () => {
    expect(parseMsg({ type: 'started', term: 0 })).toEqual({ type: 'started', term: 0 })
  })

  it.each([
    ['a missing term', { type: 'started' }],
    ['a negative term', { type: 'started', term: -1 }],
    ['a string term', { type: 'started', term: '0' }],
  ])('returns null for %s', (_name, raw) => {
    expect(parseMsg(raw)).toBeNull()
  })
})

describe('ping and pong', () => {
  it('accepts a ping, which says nothing but that the phone is back', () => {
    expect(parseMsg({ type: 'ping' })).toEqual({ type: 'ping' })
    expect(parseMsg({ type: 'ping', extra: 1 })).toEqual({ type: 'ping' })
  })

  it('accepts a pong, which any page sends back, so it carries nothing', () => {
    expect(parseMsg({ type: 'pong' })).toEqual({ type: 'pong' })
    expect(parseMsg({ type: 'pong', term: 3 })).toEqual({ type: 'pong' })
  })
})

const stroke = { color: 1, size: 2, erase: false, pts: [0, 0, 1000, 1000] }

describe('game messages', () => {
  it('accepts a submit with a drawing, a blank one included', () => {
    expect(parseMsg({ type: 'submit', step: 2, drawing: [stroke] })).toEqual({ type: 'submit', step: 2, drawing: [stroke] })
    expect(parseMsg({ type: 'submit', step: 0, drawing: [] })).toEqual({ type: 'submit', step: 0, drawing: [] })
  })

  it('accepts a task that shows a word or a drawing', () => {
    const base = { type: 'task', term: 0, step: 1, total: 3, players: 3, kind: 'guess', sent: false, remainingMs: 59_000 }
    expect(parseMsg({ ...base, show: { kind: 'drawing', drawing: [stroke] } })).toEqual({
      ...base,
      show: { kind: 'drawing', drawing: [stroke] },
    })
    expect(parseMsg({ ...base, step: 0, kind: 'draw', show: { kind: 'word', word: '貓' } })).toMatchObject({
      show: { kind: 'word', word: '貓' },
    })
  })

  it('accepts progress', () => {
    expect(parseMsg({ type: 'progress', term: 0, step: 1, submitted: [pid(1), pid(2)] })).toEqual({
      type: 'progress',
      term: 0,
      step: 1,
      submitted: [pid(1), pid(2)],
    })
  })

  it('accepts the write phase as the slot of a submit and of progress', () => {
    expect(parseMsg({ type: 'submit', step: 'write', drawing: [stroke] })).toEqual({ type: 'submit', step: 'write', drawing: [stroke] })
    expect(parseMsg({ type: 'submit', step: 'write', drawing: [] })).toEqual({ type: 'submit', step: 'write', drawing: [] })
    expect(parseMsg({ type: 'progress', term: 0, step: 'write', submitted: [pid(1)] })).toEqual({
      type: 'progress',
      term: 0,
      step: 'write',
      submitted: [pid(1)],
    })
  })

  it('accepts a write task, which has no step and nothing to show', () => {
    const write = { type: 'task', term: 0, kind: 'write', players: 3, sent: false, remainingMs: 60_000 }
    expect(parseMsg(write)).toEqual(write)
  })

  it('drops a step, a total and a show from a write task', () => {
    const write = { type: 'task', term: 0, kind: 'write', players: 3, sent: false, remainingMs: 60_000 }
    expect(parseMsg({ ...write, step: 0, total: 2, show: { kind: 'word', word: 'a' } })).toEqual(write)
  })

  it('accepts a task of a game with one step fewer than players, as hand-written prompts make', () => {
    const last = { type: 'task', term: 0, step: 1, total: 2, players: 3, kind: 'guess', sent: true, remainingMs: 1, show: { kind: 'drawing', drawing: [] } }
    expect(parseMsg(last)).toEqual(last)
  })

  const task = { type: 'task', term: 0, step: 0, total: 3, players: 3, kind: 'draw', sent: false, remainingMs: 1, show: { kind: 'word', word: 'a' } }
  const writeTask = { type: 'task', term: 0, kind: 'write', players: 3, sent: false, remainingMs: 60_000 }
  it.each([
    ['a submit without a drawing', { type: 'submit', step: 0 }],
    ['a submit with a bad stroke', { type: 'submit', step: 0, drawing: [{ ...stroke, color: 99 }] }],
    ['a submit with a negative step', { type: 'submit', step: -1, drawing: [] }],
    ['a task with an unknown kind', { ...task, kind: 'video' }],
    ['a task past the last step', { ...task, step: 3 }],
    ['a task past the last step of a shorter game', { ...task, total: 2, step: 2 }],
    ['a task with more steps than players', { ...task, total: 4 }],
    ['a task without a total', { ...task, total: undefined }],
    ['a task without a players count', { ...task, players: undefined }],
    ['a task with nobody playing', { ...task, players: 0, total: 0 }],
    ['a task with an empty word', { ...task, show: { kind: 'word', word: '' } }],
    ['a task with an unknown show', { ...task, show: { kind: 'video' } }],
    ['a task with a bad drawing', { ...task, show: { kind: 'drawing', drawing: 'x' } }],
    ['a task with negative time left', { ...task, remainingMs: -5 }],
    ['progress with a bad player id', { type: 'progress', term: 0, step: 0, submitted: ['nope'] }],
    ['a submit for a slot that is not a step or write', { type: 'submit', step: 'draw', drawing: [] }],
    ['a submit for the write slot in other letters', { type: 'submit', step: 'Write', drawing: [] }],
    ['a submit with a null step', { type: 'submit', step: null, drawing: [] }],
    ['a submit with a fractional step', { type: 'submit', step: 1.5, drawing: [] }],
    ['a write submit with a bad stroke', { type: 'submit', step: 'write', drawing: [{ ...stroke, size: 7 }] }],
    ['progress for an unknown slot', { type: 'progress', term: 0, step: 'writing', submitted: [] }],
    ['progress with a null step', { type: 'progress', term: 0, step: null, submitted: [] }],
    ['progress with a negative step', { type: 'progress', term: 0, step: -1, submitted: [] }],
    ['a write task with nobody playing', { ...writeTask, players: 0 }],
    ['a write task without a players count', { ...writeTask, players: undefined }],
    ['a write task with a string players count', { ...writeTask, players: '3' }],
    ['a write task with negative time left', { ...writeTask, remainingMs: -1 }],
    ['a write task without time left', { ...writeTask, remainingMs: undefined }],
    ['a write task without a term', { ...writeTask, term: undefined }],
    ['a write task with a fractional term', { ...writeTask, term: 0.5 }],
    ['a step task without a step', { ...task, step: undefined }],
    ['a step task without a show', { ...task, show: undefined }],
    ['a step task without the sent flag', { ...task, sent: undefined }],
    ['a step task with a string sent flag', { ...task, sent: 'true' }],
    ['a write task without the sent flag', { ...writeTask, sent: undefined }],
  ])('returns null for %s', (_name, raw) => {
    expect(parseMsg(raw)).toBeNull()
  })
})

describe('review messages', () => {
  const review = { type: 'review', term: 0, seq: 5, chain: 1, page: 2, total: 3, pageCount: 4, content: { kind: 'guess', by: '小美', drawing: [stroke] } }

  it('accepts the prompt on page 0 and a drawing or a guess on later pages', () => {
    const prompt = { ...review, chain: 0, page: 0, content: { kind: 'prompt', by: '阿明', prompt: { kind: 'word', word: '貓' } } }
    expect(parseMsg(prompt)).toEqual(prompt)
    expect(parseMsg({ ...review, page: 1, content: { kind: 'draw', by: '阿明', drawing: [stroke] } })).toMatchObject({ page: 1 })
    expect(parseMsg(review)).toEqual(review)
    expect(parseMsg({ ...review, content: { kind: 'guess', by: '小美', drawing: [] } })).toMatchObject({ page: 2 })
  })

  it('accepts a prompt that was written by hand, blank included', () => {
    const base = { ...review, chain: 0, page: 0 }
    const drawn = { ...base, content: { kind: 'prompt', by: '阿明', prompt: { kind: 'hand', drawing: [stroke] } } }
    const blank = { ...base, content: { kind: 'prompt', by: '阿明', prompt: { kind: 'hand', drawing: [] } } }
    expect(parseMsg(drawn)).toEqual(drawn)
    expect(parseMsg(blank)).toEqual(blank)
  })

  it('accepts the last page of the last chain', () => {
    const last = { ...review, chain: 2, page: 3, content: { kind: 'draw', by: '小美', drawing: [] } }
    expect(parseMsg(last)).toEqual(last)
  })

  it('accepts the pages of a chain one shorter than players + 1, and nothing past them', () => {
    const short = { ...review, pageCount: 3 }
    expect(parseMsg(short)).toEqual(short)
    expect(parseMsg({ ...short, chain: 2, page: 2, content: { kind: 'guess', by: '小美', drawing: [] } })).toMatchObject({ pageCount: 3 })
    expect(parseMsg({ ...short, page: 3, content: { kind: 'draw', by: '小美', drawing: [] } })).toBeNull()
  })

  it('cleans the name and drops fields it does not know', () => {
    const msg = parseMsg({ ...review, extra: 1, content: { kind: 'guess', by: '  小美  ', drawing: [], extra: 1 } })
    expect(msg).toEqual({ ...review, content: { kind: 'guess', by: '小美', drawing: [] } })
  })

  it('accepts end and lobby with a term', () => {
    expect(parseMsg({ type: 'end', term: 0 })).toEqual({ type: 'end', term: 0 })
    expect(parseMsg({ type: 'lobby', term: 2 })).toEqual({ type: 'lobby', term: 2 })
  })

  it.each([
    ['a missing content', { ...review, content: undefined }],
    ['a null content', { ...review, content: null }],
    ['an unknown content kind', { ...review, content: { kind: 'video', by: 'a' } }],
    ['a prompt with an empty word', { ...review, page: 0, content: { kind: 'prompt', by: 'a', prompt: { kind: 'word', word: '' } } }],
    ['a prompt without a prompt', { ...review, page: 0, content: { kind: 'prompt', by: 'a' } }],
    ['a prompt that is a bare word', { ...review, page: 0, content: { kind: 'prompt', by: 'a', word: 'x' } }],
    ['a prompt of an unknown kind', { ...review, page: 0, content: { kind: 'prompt', by: 'a', prompt: { kind: 'photo' } } }],
    ['a null prompt', { ...review, page: 0, content: { kind: 'prompt', by: 'a', prompt: null } }],
    ['a hand prompt without a drawing', { ...review, page: 0, content: { kind: 'prompt', by: 'a', prompt: { kind: 'hand' } } }],
    ['a hand prompt with a drawing that is not a list', { ...review, page: 0, content: { kind: 'prompt', by: 'a', prompt: { kind: 'hand', drawing: 'x' } } }],
    ['a hand prompt with a bad stroke', { ...review, page: 0, content: { kind: 'prompt', by: 'a', prompt: { kind: 'hand', drawing: [{ ...stroke, pts: [1] }] } } }],
    ['a hand prompt on a later page', { ...review, content: { kind: 'prompt', by: 'a', prompt: { kind: 'hand', drawing: [] } } }],
    ['a drawing without strokes array', { ...review, content: { kind: 'guess', by: 'a', drawing: 'x' } }],
    ['a drawing with a bad stroke', { ...review, content: { kind: 'guess', by: 'a', drawing: [{ ...stroke, color: 9 }] } }],
    ['a blank name', { ...review, content: { kind: 'guess', by: '  ', drawing: [] } }],
    ['a missing name', { ...review, content: { kind: 'guess', drawing: [] } }],
    ['a prompt on a later page', { ...review, content: { kind: 'prompt', by: 'a', prompt: { kind: 'word', word: 'x' } } }],
    ['a drawing on page 0', { ...review, page: 0, content: { kind: 'draw', by: 'a', drawing: [] } }],
    ['a draw on a guess page', { ...review, content: { kind: 'draw', by: 'a', drawing: [] } }],
    ['a guess on a draw page', { ...review, page: 1, content: { kind: 'guess', by: 'a', drawing: [] } }],
    ['a chain past the last', { ...review, chain: 3 }],
    ['a page past the last', { ...review, page: 4 }],
    ['a page at the end of a shorter chain', { ...review, pageCount: 2 }],
    ['more pages than players + 1', { ...review, pageCount: 5, page: 4, content: { kind: 'guess', by: 'a', drawing: [] } }],
    ['no pages', { ...review, pageCount: 0 }],
    ['a missing page count', { ...review, pageCount: undefined }],
    ['a fractional page count', { ...review, pageCount: 3.5 }],
    ['a string page count', { ...review, pageCount: '4' }],
    ['no chains', { ...review, total: 0, chain: 0, page: 0, pageCount: 1 }],
    ['a negative chain', { ...review, chain: -1 }],
    ['a fractional page', { ...review, page: 1.5 }],
    ['a string page', { ...review, page: '2' }],
    ['a missing term', { ...review, term: undefined }],
    ['a missing seq', { ...review, seq: undefined }],
    ['a negative seq', { ...review, seq: -1 }],
    ['a string seq', { ...review, seq: '5' }],
    ['a missing total', { ...review, total: undefined }],
    ['end without a term', { type: 'end' }],
    ['lobby with a string term', { type: 'lobby', term: '0' }],
    ['the retired done message', { type: 'done', term: 0 }],
  ])('returns null for %s', (_name, raw) => {
    expect(parseMsg(raw)).toBeNull()
  })
})

describe('replica', () => {
  const players: Player[] = crowd(3)
  const seconds = { draw: 90, guess: 60 }
  const words = ['a', 'b', 'c'].map((word) => ({ kind: 'word' as const, word }))
  const step0 = startGame(players, words, seconds, 1000)
  // Everyone hands in step 0, so the game is on step 1 with one page in each chain.
  const step1 = players.reduce<Game>((g, p) => reduce(g, { type: 'submit', by: p.id, step: 0, drawing: [stroke], now: 2000 }), step0)
  const writing = reduce(startWrite(players, seconds, 1000), { type: 'submit', by: pid(1), step: 'write', drawing: [stroke], now: 1500 })
  let finished: Game = step1
  for (let s = 1; s < 3; s++) finished = players.reduce<Game>((g, p) => reduce(g, { type: 'submit', by: p.id, step: s, drawing: [], now: 3000 }), finished)
  const review = reduce(finished, { type: 'next' })
  let end = review
  for (let i = 0; i < 20; i++) end = reduce(end, { type: 'next' })
  // The same game with prompts written by hand: one step fewer, so the review chains have 2 pages and the game's shift is 1.
  const hands = players.map(() => ({ kind: 'hand' as const, drawing: [stroke] }))
  const own0 = startGame(players, hands, seconds, 1000)
  const own1 = players.reduce<Game>((g, p) => reduce(g, { type: 'submit', by: p.id, step: 0, drawing: [stroke], now: 2000 }), own0)
  const ownDone = players.reduce<Game>((g, p) => reduce(g, { type: 'submit', by: p.id, step: 1, drawing: [], now: 3000 }), own1)
  const ownReview = reduce(ownDone, { type: 'next' })
  let ownEnd = ownReview
  for (let i = 0; i < 20; i++) ownEnd = reduce(ownEnd, { type: 'next' })
  const state = (game: Game | null): HostState => ({ lineage, openedAt: 1, term: 2, host: pid(0), lobby: players, game })
  const full = (game: Game | null) => ({ type: 'replica', term: 2, seq: 4, at: 5000, kind: 'full', state: state(game) })
  // Through JSON, as it travels.
  const wire = (x: unknown) => parseMsg(JSON.parse(JSON.stringify(x)))

  it.each([
    ['the lobby', null],
    ['the write phase', writing],
    ['step 0', step0],
    ['a later step', step1],
    ['the review', review],
    ['the end', end],
    ['step 0 of a game with hand-written prompts', own0],
    ['its last step', own1],
    ['its review', ownReview],
    ['its end', ownEnd],
  ])('carries the whole state in %s', (_name, game) => {
    expect(wire(full(game))).toEqual(full(game))
  })

  it.each([
    ['a submit with its page', { type: 'submit', by: pid(1), step: 1, drawing: [stroke], now: 9 }],
    ['a write-phase submit', { type: 'submit', by: pid(1), step: 'write', drawing: [], now: 9 }],
    ['a tick', { type: 'tick', now: 9 }],
    ['a presence', { type: 'presence', id: pid(2), online: false, now: 9 }],
    ['a flip forward', { type: 'next' }],
    ['a flip back', { type: 'prev' }],
  ])('carries %s as an event', (_name, event) => {
    const msg = { type: 'replica', term: 2, seq: 5, at: 5000, kind: 'event', event }
    expect(wire(msg)).toEqual(msg)
  })

  it('accepts a request for the whole state', () => {
    expect(parseMsg({ type: 'sync' })).toEqual({ type: 'sync' })
  })

  const event = { type: 'replica', term: 2, seq: 5, at: 5000, kind: 'event', event: { type: 'tick', now: 9 } }
  const s1 = step1 as Extract<Game, { phase: 'step' }>
  it.each([
    ['a missing seq', { ...event, seq: undefined }],
    ['a negative seq', { ...event, seq: -1 }],
    ['a missing clock', { ...event, at: undefined }],
    ['a missing term', { ...event, term: undefined }],
    ['an unknown kind', { ...event, kind: 'diff' }],
    ['an unknown event', { ...event, event: { type: 'start' } }],
    ['a submit from a bad id', { ...event, event: { type: 'submit', by: 'x', step: 1, drawing: [], now: 9 } }],
    ['a submit with a bad stroke', { ...event, event: { type: 'submit', by: pid(1), step: 1, drawing: [{ ...stroke, pts: [1] }], now: 9 } }],
    ['a submit for no slot', { ...event, event: { type: 'submit', by: pid(1), step: -1, drawing: [], now: 9 } }],
    ['a tick without a time', { ...event, event: { type: 'tick' } }],
    ['a presence without a flag', { ...event, event: { type: 'presence', id: pid(1), now: 9 } }],
    ['a state of another term', { ...full(step1), term: 3 }],
    ['a state without a lineage', { ...full(null), state: { ...state(null), lineage: 'x' } }],
    ['a state without a host', { ...full(null), state: { ...state(null), host: undefined } }],
    ['a state with an empty lobby', { ...full(null), state: { ...state(null), lobby: [] } }],
    ['a state with a missing game', { ...full(null), state: { ...state(null), game: undefined } }],
    ['a game of an unknown phase', full({ ...s1, phase: 'pause' } as unknown as Game)],
    ['a step past the last', full({ ...s1, step: 3 })],
    ['a step without a shift', full({ ...s1, shift: undefined } as unknown as Game)],
    ['a step with a fractional shift', full({ ...s1, shift: 0.5 })],
    ['a word-bank step with a shift', full({ ...s1, shift: 1 })],
    ['a hand-prompt step without the shift', full({ ...(own1 as Extract<Game, { phase: 'step' }>), shift: 0 })],
    ['a hand-prompt step with a shift of 2', full({ ...(own1 as Extract<Game, { phase: 'step' }>), shift: 2 })],
    ['a step past the last of a game with a shift', full({ ...(own0 as Extract<Game, { phase: 'step' }>), step: 2 })],
    ['a step without seconds', full({ ...s1, seconds: { draw: 0, guess: 60 } })],
    ['a step with a chain missing', full({ ...s1, chains: s1.chains.slice(1) })],
    ['a step with a chain too long for it', full({ ...s1, chains: s1.chains.with(0, { ...s1.chains[0], pages: Array(3).fill(s1.chains[0].pages[0]) }) })],
    ['a chain with a bad owner', full({ ...s1, chains: s1.chains.with(0, { ...s1.chains[0], owner: 'x' as PlayerId }) })],
    ['a page of an unknown kind', full({ ...s1, chains: s1.chains.with(0, { ...s1.chains[0], pages: [{ by: pid(0), kind: 'write' as 'draw', drawing: [] }] }) })],
    ['a write phase with a written list too short', full({ ...writing, written: [null] } as Game)],
    ['a write phase with a bad written drawing', full({ ...writing, written: [null, [{ ...stroke, color: 9 }], null] } as Game)],
    ['a review on a page past the last', full({ ...(review as Extract<Game, { phase: 'review' }>), page: 4 })],
    ['an end with unfinished chains', full({ phase: 'end', players, chains: s1.chains })],
    ['a review of hand-written prompts on a page past the last', full({ ...(ownReview as Extract<Game, { phase: 'review' }>), page: 3 })],
    ['an end of hand-written prompts with a chain one page too long', full({ phase: 'end', players, chains: (finished as Extract<Game, { phase: 'review' }>).chains.map((c, i) => ({ ...c, prompt: hands[i] })) })],
    ['an end of word prompts with a chain one page too short', full({ phase: 'end', players, chains: (ownDone as Extract<Game, { phase: 'review' }>).chains.map((c, i) => ({ ...c, prompt: words[i] })) })],
    ['an end with chains of different length', full({ phase: 'end', players, chains: (ownDone as Extract<Game, { phase: 'review' }>).chains.with(0, (finished as Extract<Game, { phase: 'review' }>).chains[0]) })],
  ])('returns null for %s', (_name, raw) => {
    expect(wire(raw)).toBeNull()
  })
})
