/** Random and stored in localStorage, so a player who reloads is recognised as the same person. */
export type PlayerId = string & { readonly __brand: 'PlayerId' }
/** `online` is false for a player whose connection is gone during a game: the seat stays, nobody waits for them. */
export type Player = { id: PlayerId; name: string; online: boolean }

export const MAX_NAME = 12
export const MAX_PLAYERS = 10
export const MIN_PLAYERS = 3

const ID_KEY = 'telephone.playerId'
const NAME_KEY = 'telephone.name'

export function parsePlayerId(s: unknown): PlayerId | null {
  return typeof s === 'string' && /^[0-9a-f]{16,64}$/.test(s) ? (s as PlayerId) : null
}

/**
 * Trims, caps at MAX_NAME code points (an emoji counts once) and returns null when nothing is left.
 * Running it twice gives the same result, so a name can be cleaned at every edge it crosses.
 */
export function cleanName(s: string): string | null {
  const name = Array.from(s.trim()).slice(0, MAX_NAME).join('').trim()
  return name || null
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // storage full or unavailable (private mode): the value lasts for this page load only
  }
}

/** LAN pages are plain http, not a secure context, so `crypto.randomUUID` is missing there. */
function randomId(): PlayerId {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') as PlayerId
}

export function getPlayerId(): PlayerId {
  const stored = parsePlayerId(read(ID_KEY))
  if (stored) return stored
  const id = randomId()
  write(ID_KEY, id)
  return id
}

export function loadName(): string | null {
  const raw = read(NAME_KEY)
  return raw === null ? null : cleanName(raw)
}

export function saveName(name: string): void {
  const clean = cleanName(name)
  if (clean) write(NAME_KEY, clean)
}

/**
 * The host's view of who is in the room. `players[0]` is always the host.
 * `peers` maps a connection to its player: a player who reloads owns two connections until the old one times out.
 */
export type Roster = { players: readonly Player[]; peers: ReadonlyMap<string, PlayerId> }

export function newRoster(host: Player): Roster {
  return { players: [host], peers: new Map() }
}

/**
 * A `hello` arrived from `peer`. A known id keeps its place (a reload is not a second player) and may rename itself,
 * except the host, whose name is its own. An unknown id is appended unless the room is full.
 * Returns the same object when nothing changed. `players` keeps its identity when only `peers` changed,
 * so `next.players !== prev.players` tells a caller whether the list needs broadcasting.
 */
export function addHello(r: Roster, peer: string, p: Player): Roster | 'full' {
  const at = r.players.findIndex((q) => q.id === p.id)
  if (at === -1 && r.players.length >= MAX_PLAYERS) return 'full'

  let players = r.players
  if (at === -1) players = [...r.players, p]
  else if (at > 0 && r.players[at].name !== p.name) players = r.players.map((q, i) => (i === at ? p : q))

  const peers = r.peers.get(peer) === p.id ? r.peers : new Map(r.peers).set(peer, p.id)
  return players === r.players && peers === r.peers ? r : { players, peers }
}

/** A connection left. Its player goes too, unless the same player still has another connection, or is the host. */
export function removePeer(r: Roster, peer: string): Roster {
  const id = r.peers.get(peer)
  if (id === undefined) return r
  const peers = new Map(r.peers)
  peers.delete(peer)
  const stays = id === r.players[0].id || [...peers.values()].includes(id)
  return { players: stays ? r.players : r.players.filter((q) => q.id !== id), peers }
}
