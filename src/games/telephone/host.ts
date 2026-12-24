// Host handover: who is host, who takes over when it goes quiet, and the copy of its state every player keeps for that.
import type { Drawing } from './drawing'
import { reduce, slotOf, type Game, type GameEvent } from './game'
import type { Player, PlayerId } from './player'
import type { ReplicaMsg } from './protocol'

/**
 * How long a player hears nothing from its host before treating it as gone.
 * 假設，待真機驗證（A8）: the players stay connected to each other when the host goes, and 10 s tells a host that is gone
 * from one that is only slow.
 */
export const HOST_GRACE_MS = 10_000
/** The host says something at least this often, so a silent host is a missing host. */
export const BEAT_MS = 2000
/** Silence after which every phone says 主機離線，換人接手中. */
export const QUIET_MS = 4000
/** Each candidate waits this much longer than the one before it, so the first one has taken over by the time the next would. */
export const RANK_MS = 5000

/**
 * Random, made when a room opens and kept by every host after a handover. It tells a new host of the same room apart from
 * another room that drew the same code.
 */
export type Lineage = string & { readonly __brand: 'Lineage' }

/** What a host announces about itself. `playerId` is its seat; `openedAt` is when the lineage began. */
export type HostInfo = { term: number; lineage: Lineage; openedAt: number; playerId: PlayerId }

/**
 * What the host keeps, and what the players in line to take over hold a copy of (see HOLDERS).
 * `host` is the player who is host in `term`. `lobby` is the lobby list, host first; `game` is null in the lobby.
 * A game's `endsAt` is on the host's clock.
 */
export type HostState = { lineage: Lineage; openedAt: number; term: number; host: PlayerId; lobby: Player[]; game: Game | null }

/** A player's copy of its host's state, and the number of the last replica that went into it. */
export type Holder = { state: HostState; seq: number }

/** A host as a player knows it: what it last announced, and when it was last heard, on the player's clock. */
export type KnownHost = HostInfo & { heard: number }

/** The lineage and term of the host a page follows. It never follows an older term of that lineage, nor another lineage. */
export type Seen = { lineage: Lineage; term: number }

export function newLineage(): Lineage {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') as Lineage
}

/** A room just opened by `self`. */
export function openRoom(self: Player, now: number, lineage = newLineage()): HostState {
  return { lineage, openedAt: now, term: 0, host: self.id, lobby: [self], game: null }
}

/** Everyone the state lists: the game's seats, or the lobby. */
export const playersOf = (s: HostState): Player[] => s.game?.players ?? s.lobby

type Ranked = HostInfo & { peer: string }

/**
 * True when host `a` wins over host `b`. Two lineages are two rooms that drew one code: the one opened first keeps it.
 * Within a lineage the higher term wins, then the smaller player id, then the smaller peer id. Nothing here depends on
 * who asks (a roster order is each page's own copy and is not the same everywhere), so every page picks the same one.
 */
export function beats(a: Ranked, b: Ranked): boolean {
  if (a.lineage !== b.lineage) return a.openedAt !== b.openedAt ? a.openedAt < b.openedAt : a.lineage < b.lineage
  if (a.term !== b.term) return a.term > b.term
  if (a.playerId !== b.playerId) return a.playerId < b.playerId
  return a.peer < b.peer
}

/**
 * How long a page has been without a word from its host, in ms. It counts from the later of the host's last message and
 * `wokeAt`, the last time the page woke up (joined the room, came back online, came back to the foreground): a page that
 * was away heard nothing for reasons that say nothing about the host.
 */
export const silentFor = (now: number, heard: number, wokeAt: number): number => now - Math.max(heard, wokeAt)

/**
 * The host to follow: the best by `beats` among those not silent for HOST_GRACE_MS (see `silentFor`), of the lineage and
 * term already followed.
 */
export function pickHost(hosts: ReadonlyMap<string, KnownHost>, now: number, wokeAt: number, seen: Seen | null): string | null {
  let best: Ranked | null = null
  for (const [peer, h] of hosts) {
    if (silentFor(now, h.heard, wokeAt) >= HOST_GRACE_MS) continue
    if (seen && (h.lineage !== seen.lineage || h.term < seen.term)) continue
    const candidate = { ...h, peer }
    if (!best || beats(candidate, best)) best = candidate
  }
  return best?.peer ?? null
}

/** Who may take over from host `old`, in the order they try: everyone else in the list who is online. */
export function successors(players: readonly Player[], old: PlayerId): PlayerId[] {
  return players.filter((p) => p.online && p.id !== old).map((p) => p.id)
}

/**
 * How many players get the host's replicas, and the only ones who can take over: the first candidates in line. A copy for
 * every player of a 10-player game came to 29.9 MB (bank) and 30.9 MB (own prompts), counted with 90 s doodles and
 * 10-character guesses, over the plan's 30 MB. If the host and both of them go at once, nobody can take over.
 */
export const HOLDERS = 2

/** The players the host `old` sends replicas to, in the order they take over. */
export const holdersOf = (players: readonly Player[], old: PlayerId): PlayerId[] => successors(players, old).slice(0, HOLDERS)

/** How long candidate `rank` waits in silence: the grace, plus RANK_MS for each candidate ahead of it. */
export const takeoverAfter = (rank: number): number => HOST_GRACE_MS + rank * RANK_MS

/**
 * True when `self` takes over from the host its copy came from, after `silent` ms without a word from any host (see
 * `silentFor`) and with at least one connected peer besides the old host to host for: a page that lost its own network
 * hears nobody and must not name itself host of a room it cannot reach.
 * `players` is the newest list the host sent, not the copy's: a player whose copy went stale after it stopped being a
 * holder must not count itself in line.
 */
export function shouldTakeOver(h: Holder, players: readonly Player[], self: PlayerId, silent: number, others: number): boolean {
  const rank = holdersOf(players, h.state.host).indexOf(self)
  return rank !== -1 && others > 0 && silent >= takeoverAfter(rank)
}

/** The whole state, for a peer that says hello or lost track, and for everyone when the lobby changes or a game starts. */
export function fullReplica(state: HostState, seq: number, at: number): ReplicaMsg {
  return { type: 'replica', term: state.term, seq, at, kind: 'full', state }
}

/** One event the host's game took. A submit carries just its page, not the chains. */
export function eventReplica(term: number, seq: number, event: GameEvent, at: number): ReplicaMsg {
  return { type: 'replica', term, seq, at, kind: 'event', event }
}

/**
 * How `host` took over from copy `h`: what `resume` needs, so every player holding the same copy rebuilds the same state
 * instead of being sent all of it. The new term's events count from 0.
 */
export function resumeReplica(h: Holder, host: Player, lastAt: number, now: number, page: Drawing | null): ReplicaMsg {
  return { type: 'replica', term: h.state.term + 1, seq: 0, at: now, kind: 'resume', base: h.seq, host, lastAt, now, page }
}

/**
 * A player takes a replica from its host. A whole state replaces the copy. An event goes in only right after the one
 * numbered before it, and a takeover only onto the copy it was taken from; both run the code the host ran, so the copy stays
 * equal to the host's state. Null means the copy is missing or behind: ask for the whole state.
 */
export function applyReplica(h: Holder | null, msg: ReplicaMsg): Holder | null {
  switch (msg.kind) {
    case 'full':
      return { state: msg.state, seq: msg.seq }
    case 'resume':
      if (!h || h.state.term + 1 !== msg.term || h.seq !== msg.base) return null
      return { state: resume(h.state, msg.host, msg.lastAt, msg.now, msg.page), seq: 0 }
    case 'event':
      if (!h?.state.game || h.state.term !== msg.term || msg.seq !== h.seq + 1) return null
      return { state: { ...h.state, game: reduce(h.state.game, msg.event) }, seq: msg.seq }
  }
}

/**
 * The state a player carries on with when it takes over: the next term, itself as host and its old host offline.
 * The clock stood still while nobody was host: each deadline gets the time that was left at `lastAt` (the old host's clock
 * when it was last heard), counted from `now`. `page` is what this player handed in for the step the copy is on, which may
 * have gone down with the old host; it goes in again.
 */
export function resume(s: HostState, self: Player, lastAt: number, now: number, page: Drawing | null): HostState {
  const next: HostState = { ...s, term: s.term + 1, host: self.id, lobby: [self] }
  if (!s.game) return next
  let game = s.game
  if (game.phase === 'step' || game.phase === 'write') {
    game = { ...game, endsAt: now + Math.max(0, game.endsAt - lastAt) }
    if (page) game = reduce(game, { type: 'submit', by: self.id, step: slotOf(game), drawing: page, now })
  }
  return { ...next, game: reduce(game, { type: 'presence', id: s.host, online: false, now }) }
}
