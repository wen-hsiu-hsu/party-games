import { parseDrawing, type Drawing } from './drawing'
import type { Show } from './game'
import { cleanName, MAX_PLAYERS, parsePlayerId, type Player, type PlayerId } from './player'

/** The host announces itself to every peer that joins its room. `term` is 0 until a host handover exists. */
export type HostMsg = { type: 'host'; term: number; openedAt: number }

/** Player to host, in answer to `host`. A player who reloads says hello again from the new connection. */
export type HelloMsg = { type: 'hello'; playerId: PlayerId; name: string }

/** Host to everyone: the lobby, host first. */
export type RosterMsg = { type: 'roster'; term: number; players: Player[] }

/** Host to one peer whose `hello` found no free seat. */
export type FullMsg = { type: 'full'; term: number }

/** Player to host: the page for `step`. Sent once, by the player's tap or by its own deadline. */
export type SubmitMsg = { type: 'submit'; step: number; drawing: Drawing }

/** Host to one player: what to do now. The deadline travels as time left, because phone clocks disagree. */
export type TaskMsg = { type: 'task'; term: number; step: number; total: number; kind: 'draw' | 'guess'; show: Show; remainingMs: number }

/** Host to everyone: who has handed in the page for `step`. */
export type ProgressMsg = { type: 'progress'; term: number; step: number; submitted: PlayerId[] }

/** Host to everyone: the last step is over. */
export type DoneMsg = { type: 'done'; term: number }

/** Every message on the wire. The union grows as the game gets more steps. */
export type Msg = HostMsg | HelloMsg | RosterMsg | FullMsg | SubmitMsg | TaskMsg | ProgressMsg | DoneMsg

export type PeerEvent = { kind: 'join' | 'leave'; peer: string; user: string }

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

/** A player needs a valid id and a name that survives cleaning. The cleaned name is what gets kept. */
function parsePlayer(raw: unknown): Player | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { id, name } = raw as Record<string, unknown>
  const playerId = parsePlayerId(id)
  const clean = typeof name === 'string' ? cleanName(name) : null
  return playerId && clean ? { id: playerId, name: clean } : null
}

function parseShow(raw: unknown): Show | null {
  if (typeof raw !== 'object' || raw === null) return null
  const s = raw as Record<string, unknown>
  if (s.kind === 'word') return typeof s.word === 'string' && s.word ? { kind: 'word', word: s.word } : null
  if (s.kind !== 'drawing') return null
  const drawing = parseDrawing(s.drawing)
  return drawing ? { kind: 'drawing', drawing } : null
}

/** Parses anything that came off the wire once, at the edge. Malformed input is dropped. */
export function parseMsg(raw: unknown): Msg | null {
  if (typeof raw !== 'object' || raw === null) return null
  const m = raw as Record<string, unknown>
  switch (m.type) {
    case 'host':
      return isCount(m.term) && isCount(m.openedAt) ? { type: 'host', term: m.term, openedAt: m.openedAt } : null
    case 'hello': {
      const p = parsePlayer({ id: m.playerId, name: m.name })
      return p ? { type: 'hello', playerId: p.id, name: p.name } : null
    }
    case 'roster': {
      if (!isCount(m.term) || !Array.isArray(m.players)) return null
      if (m.players.length < 1 || m.players.length > MAX_PLAYERS) return null
      const players = m.players.flatMap((p) => parsePlayer(p) ?? [])
      return players.length === m.players.length ? { type: 'roster', term: m.term, players } : null
    }
    case 'full':
      return isCount(m.term) ? { type: 'full', term: m.term } : null
    case 'submit': {
      const drawing = parseDrawing(m.drawing)
      return isCount(m.step) && drawing ? { type: 'submit', step: m.step, drawing } : null
    }
    case 'task': {
      const show = parseShow(m.show)
      if (!show || !isCount(m.term) || !isCount(m.step) || !isCount(m.remainingMs)) return null
      if (!isCount(m.total) || m.step >= m.total || (m.kind !== 'draw' && m.kind !== 'guess')) return null
      return { type: 'task', term: m.term, step: m.step, total: m.total, kind: m.kind, show, remainingMs: m.remainingMs }
    }
    case 'progress': {
      if (!isCount(m.term) || !isCount(m.step) || !Array.isArray(m.submitted)) return null
      const submitted = m.submitted.flatMap((id) => parsePlayerId(id) ?? [])
      return submitted.length === m.submitted.length ? { type: 'progress', term: m.term, step: m.step, submitted } : null
    }
    case 'done':
      return isCount(m.term) ? { type: 'done', term: m.term } : null
    default:
      return null
  }
}

/** True when `a` should win over `b`: it opened first, and the smaller peer id breaks a tie. */
export function olderHost(a: { openedAt: number; peer: string }, b: { openedAt: number; peer: string }): boolean {
  return a.openedAt !== b.openedAt ? a.openedAt < b.openedAt : a.peer < b.peer
}

/** Player side: the host to follow is the oldest one that announced itself and is still here. */
export function pickHost(hosts: ReadonlyMap<string, number>): string | null {
  let best: { openedAt: number; peer: string } | null = null
  for (const [peer, openedAt] of hosts) {
    if (!best || olderHost({ openedAt, peer }, best)) best = { openedAt, peer }
  }
  return best?.peer ?? null
}
