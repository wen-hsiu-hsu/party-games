import { describe, expect, it } from 'vitest'
import { MAX_NAME, MAX_PLAYERS, type Player, type PlayerId } from './player'
import { olderHost, parseMsg, pickHost } from './protocol'

const pid = (n: number) => n.toString(16).padStart(16, '0') as PlayerId
const wire = (n: number, name = `p${n}`) => ({ id: pid(n), name })
const crowd = (n: number) => Array.from({ length: n }, (_, i) => wire(i))

describe('parseMsg', () => {
  it('accepts a host announcement', () => {
    expect(parseMsg({ type: 'host', term: 0, openedAt: 1_700_000_000_000 })).toEqual({
      type: 'host',
      term: 0,
      openedAt: 1_700_000_000_000,
    })
  })

  it('drops fields it does not know', () => {
    expect(parseMsg({ type: 'host', term: 2, openedAt: 5, extra: 'x' })).toEqual({
      type: 'host',
      term: 2,
      openedAt: 5,
    })
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'host'],
    ['a number', 7],
    ['an array', ['host', 0, 1]],
    ['an empty object', {}],
    ['an unknown type', { type: 'nope', term: 0, openedAt: 1 }],
    ['a host message with a hello body', { type: 'host', playerId: pid(1), name: 'a' }],
    ['a missing type', { term: 0, openedAt: 1 }],
    ['a missing term', { type: 'host', openedAt: 1 }],
    ['a missing openedAt', { type: 'host', term: 0 }],
    ['a NaN term', { type: 'host', term: NaN, openedAt: 1 }],
    ['an infinite openedAt', { type: 'host', term: 0, openedAt: Infinity }],
    ['a negative term', { type: 'host', term: -1, openedAt: 1 }],
    ['a negative openedAt', { type: 'host', term: 0, openedAt: -1 }],
    ['a fractional term', { type: 'host', term: 0.5, openedAt: 1 }],
    ['a fractional openedAt', { type: 'host', term: 0, openedAt: 1.5 }],
    ['a string term', { type: 'host', term: '0', openedAt: 1 }],
  ])('returns null for %s', (_name, raw) => {
    expect(parseMsg(raw)).toBeNull()
  })
})

describe('olderHost', () => {
  it('prefers the host that opened first', () => {
    expect(olderHost({ openedAt: 1, peer: 'z' }, { openedAt: 2, peer: 'a' })).toBe(true)
    expect(olderHost({ openedAt: 2, peer: 'a' }, { openedAt: 1, peer: 'z' })).toBe(false)
  })

  it('breaks a tie with the smaller peer id, so both sides agree', () => {
    const a = { openedAt: 5, peer: 'aaa' }
    const b = { openedAt: 5, peer: 'bbb' }
    expect(olderHost(a, b)).toBe(true)
    expect(olderHost(b, a)).toBe(false)
  })

  it('does not prefer a host over itself', () => {
    const a = { openedAt: 5, peer: 'aaa' }
    expect(olderHost(a, a)).toBe(false)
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
    const msg = parseMsg({ type: 'roster', term: 0, players: [{ ...wire(1, '  a  '), online: true }] })
    expect(msg).toEqual({ type: 'roster', term: 0, players: [{ id: pid(1), name: 'a' }] })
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

describe('pickHost', () => {
  it('has no host before anyone announces', () => {
    expect(pickHost(new Map())).toBeNull()
  })

  it('follows the oldest announced host', () => {
    expect(
      pickHost(
        new Map([
          ['late', 30],
          ['early', 10],
          ['mid', 20],
        ]),
      ),
    ).toBe('early')
  })

  it('breaks a tie the same way regardless of arrival order', () => {
    const forward = new Map([
      ['aaa', 10],
      ['bbb', 10],
    ])
    const backward = new Map([
      ['bbb', 10],
      ['aaa', 10],
    ])
    expect(pickHost(forward)).toBe('aaa')
    expect(pickHost(backward)).toBe('aaa')
  })
})
