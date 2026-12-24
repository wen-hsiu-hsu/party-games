import { describe, expect, it } from 'vitest'
import { applyPeer, countUsers, olderHost, parseMsg, pickHost } from './protocol'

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
    ['an unknown type', { type: 'roster', term: 0, openedAt: 1 }],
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

describe('host peers', () => {
  it('counts a player once even when a reload leaves two connections', () => {
    let peers = new Map<string, string>()
    peers = applyPeer(peers, { kind: 'join', peer: 'p1', user: 'bob' })
    peers = applyPeer(peers, { kind: 'join', peer: 'p2', user: 'cat' })
    expect(countUsers(peers)).toBe(2)

    peers = applyPeer(peers, { kind: 'join', peer: 'p3', user: 'bob' })
    expect(countUsers(peers)).toBe(2)

    peers = applyPeer(peers, { kind: 'leave', peer: 'p1', user: 'bob' })
    expect(countUsers(peers)).toBe(2)

    peers = applyPeer(peers, { kind: 'leave', peer: 'p3', user: 'bob' })
    expect(countUsers(peers)).toBe(1)
  })

  it('does not mutate the previous state', () => {
    const before = new Map([['p1', 'bob']])
    applyPeer(before, { kind: 'join', peer: 'p2', user: 'cat' })
    expect([...before]).toEqual([['p1', 'bob']])
  })

  it('ignores a leave from a peer it never saw', () => {
    expect(countUsers(applyPeer(new Map(), { kind: 'leave', peer: 'ghost', user: 'x' }))).toBe(0)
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
