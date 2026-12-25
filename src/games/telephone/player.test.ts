import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  addHello,
  cleanName,
  getPlayerId,
  loadName,
  MAX_NAME,
  MAX_PLAYERS,
  newRoster,
  parsePlayerId,
  removePeer,
  saveName,
  type Player,
  type PlayerId,
  type Roster,
} from './player'

const pid = (n: number) => n.toString(16).padStart(16, '0') as PlayerId
const player = (n: number, name = `p${n}`): Player => ({ id: pid(n), name, online: true })
const names = (r: Roster) => r.players.map((p) => p.name)

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  }
}

describe('cleanName', () => {
  it('trims the ends and keeps what is inside', () => {
    expect(cleanName('  小  明 ')).toBe('小  明')
  })

  it.each([[''], ['   '], ['\n\t ']])('rejects blank input %j', (s) => {
    expect(cleanName(s)).toBeNull()
  })

  it('caps CJK text at 12 characters', () => {
    expect(cleanName('一二三四五六七八九十甲乙丙丁')).toBe('一二三四五六七八九十甲乙')
  })

  it('counts an emoji as one character, not two UTF-16 units', () => {
    const name = cleanName('😀'.repeat(15))
    expect(name).toBe('😀'.repeat(MAX_NAME))
    expect(Array.from(name!)).toHaveLength(MAX_NAME)
  })

  it('does not leave a space at the cut', () => {
    expect(cleanName('abcdefghijk lmn')).toBe('abcdefghijk')
  })

  it('gives the same result when applied twice', () => {
    for (const s of ['abcdefghijk lmn', '  😀 x ', '一二三四五六七八九十甲乙丙']) {
      expect(cleanName(cleanName(s)!)).toBe(cleanName(s))
    }
  })
})

describe('parsePlayerId', () => {
  it('accepts 16 to 64 lowercase hex digits', () => {
    expect(parsePlayerId('0123456789abcdef')).toBe('0123456789abcdef')
    expect(parsePlayerId('a'.repeat(64))).toBe('a'.repeat(64))
  })

  it.each([
    ['too short', 'abc123'],
    ['too long', 'a'.repeat(65)],
    ['uppercase', 'ABCDEF0123456789'],
    ['not hex', 'g'.repeat(16)],
    ['a number', 12345],
    ['null', null],
  ])('rejects %s', (_name, raw) => {
    expect(parsePlayerId(raw)).toBeNull()
  })
})

describe('stored identity', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('creates an id once and hands the same one back afterwards', () => {
    const store = fakeStorage()
    vi.stubGlobal('localStorage', store)
    const id = getPlayerId()
    expect(parsePlayerId(id)).toBe(id)
    expect(store.data.get('telephone.playerId')).toBe(id)
    expect(getPlayerId()).toBe(id)
  })

  it('replaces a stored id that is not valid', () => {
    vi.stubGlobal('localStorage', fakeStorage({ 'telephone.playerId': 'nope' }))
    const id = getPlayerId()
    expect(id).not.toBe('nope')
    expect(parsePlayerId(id)).toBe(id)
  })

  it('still gives an id when storage throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    vi.stubGlobal('localStorage', broken)
    expect(parsePlayerId(getPlayerId())).not.toBeNull()
    expect(loadName()).toBeNull()
    expect(() => saveName('小明')).not.toThrow()
  })

  it('saves a cleaned name and loads it back', () => {
    const store = fakeStorage()
    vi.stubGlobal('localStorage', store)
    expect(loadName()).toBeNull()
    saveName('  小明  ')
    expect(store.data.get('telephone.name')).toBe('小明')
    expect(loadName()).toBe('小明')
  })

  it('does not save a blank name', () => {
    const store = fakeStorage({ 'telephone.name': '小明' })
    vi.stubGlobal('localStorage', store)
    saveName('   ')
    expect(loadName()).toBe('小明')
  })

  it('treats a stored blank name as no name', () => {
    vi.stubGlobal('localStorage', fakeStorage({ 'telephone.name': '   ' }))
    expect(loadName()).toBeNull()
  })
})

describe('addHello', () => {
  const host = player(0, 'host')

  it('starts with the host alone', () => {
    expect(names(newRoster(host))).toEqual(['host'])
  })

  it('appends a new player after the host', () => {
    const r = addHello(addHello(newRoster(host), 'a', player(1)) as Roster, 'b', player(2)) as Roster
    expect(names(r)).toEqual(['host', 'p1', 'p2'])
  })

  it('does not add a player when the same id says hello from another peer (a reload)', () => {
    const first = addHello(newRoster(host), 'old', player(1)) as Roster
    const again = addHello(first, 'new', player(1)) as Roster
    expect(names(again)).toEqual(['host', 'p1'])
    expect(again.players).toBe(first.players)
    expect([...again.peers]).toEqual([
      ['old', pid(1)],
      ['new', pid(1)],
    ])
  })

  it('returns the same roster for a repeated hello from the same peer', () => {
    const first = addHello(newRoster(host), 'a', player(1)) as Roster
    expect(addHello(first, 'a', player(1))).toBe(first)
  })

  it('keeps the position when a player renames', () => {
    let r = newRoster(host)
    for (const n of [1, 2, 3]) r = addHello(r, `peer${n}`, player(n)) as Roster
    const renamed = addHello(r, 'peer2', player(2, 'Two')) as Roster
    expect(names(renamed)).toEqual(['host', 'p1', 'Two', 'p3'])
  })

  it('maps the host id to a peer without adding a player or renaming the host', () => {
    const r = addHello(newRoster(host), 'tab2', { id: host.id, name: 'someone else', online: true }) as Roster
    expect(names(r)).toEqual(['host'])
    expect(r.peers.get('tab2')).toBe(host.id)
  })

  it('rejects the 11th player, but a known id still gets in when the room is full', () => {
    let r = newRoster(host)
    for (let n = 1; n < MAX_PLAYERS; n++) r = addHello(r, `peer${n}`, player(n)) as Roster
    expect(r.players).toHaveLength(MAX_PLAYERS)

    expect(addHello(r, 'late', player(99))).toBe('full')
    const back = addHello(r, 'peer5-reloaded', player(5)) as Roster
    expect(back.players).toHaveLength(MAX_PLAYERS)
    expect(back.players).toBe(r.players)
  })

  it('does not mutate the previous roster', () => {
    const before = newRoster(host)
    addHello(before, 'a', player(1))
    expect(names(before)).toEqual(['host'])
    expect(before.peers.size).toBe(0)
  })
})

describe('removePeer', () => {
  const host = player(0, 'host')
  const withBob = () => addHello(newRoster(host), 'bob1', player(1, 'bob')) as Roster

  it('drops a player when their only peer leaves', () => {
    expect(names(removePeer(withBob(), 'bob1'))).toEqual(['host'])
  })

  it('keeps a player while another peer still maps to them', () => {
    const reloaded = addHello(withBob(), 'bob2', player(1, 'bob')) as Roster
    const oldLeft = removePeer(reloaded, 'bob1')
    expect(names(oldLeft)).toEqual(['host', 'bob'])
    expect(names(removePeer(oldLeft, 'bob2'))).toEqual(['host'])
  })

  it('never drops the host', () => {
    const r = addHello(newRoster(host), 'tab2', host) as Roster
    expect(names(removePeer(r, 'tab2'))).toEqual(['host'])
  })

  it('returns the same roster for a peer it never saw', () => {
    const r = withBob()
    expect(removePeer(r, 'ghost')).toBe(r)
  })

  it('keeps the list identity when only a spare peer leaves, so nothing is broadcast', () => {
    const reloaded = addHello(withBob(), 'bob2', player(1, 'bob')) as Roster
    expect(removePeer(reloaded, 'bob1').players).toBe(reloaded.players)
  })

  it('does not mutate the previous roster', () => {
    const r = withBob()
    removePeer(r, 'bob1')
    expect(names(r)).toEqual(['host', 'bob'])
    expect(r.peers.has('bob1')).toBe(true)
  })
})
