import { kindOf, type StepKind } from './chain'
import { parseDrawing, type Drawing } from './drawing'
import type { Prompt, ReviewPage, Show, Slot } from './game'
import { cleanName, MAX_PLAYERS, parsePlayerId, type Player, type PlayerId } from './player'

/** The host announces itself to every peer that joins its room. `term` is 0 until a host handover exists. */
export type HostMsg = { type: 'host'; term: number; openedAt: number }

/** Player to host, in answer to `host`. A player who reloads says hello again from the new connection. */
export type HelloMsg = { type: 'hello'; playerId: PlayerId; name: string }

/** Host to everyone: the lobby, host first. Once a game has started, every seat of it with who is online. */
export type RosterMsg = { type: 'roster'; term: number; players: Player[] }

/** Host to one peer whose `hello` found no free seat. */
export type FullMsg = { type: 'full'; term: number }

/** Host to one peer whose `hello` came from nobody in the game that already started. */
export type StartedMsg = { type: 'started'; term: number }

/**
 * Player to host when a phone comes back to the foreground: are we still connected? The host answers `pong` at once.
 * No `pong` within `PONG_MS` (foreground.ts) and the phone reloads.
 */
export type PingMsg = { type: 'ping' }

/** Host to one player, in answer to `ping`. */
export type PongMsg = { type: 'pong'; term: number }

/** Player to host: the page for `step`, or the prompt for the write phase. Sent once, by the player's tap or by its own deadline. */
export type SubmitMsg = { type: 'submit'; step: Slot; drawing: Drawing }

/**
 * Host to one player: what to do now. The deadline travels as time left, because phone clocks disagree.
 * Writing a prompt (`kind: 'write'`) has no step and nothing to show. `total` is the number of steps and `players`
 * the number of people in the game; they differ by one when the prompts were written by hand.
 * `sent` is true when the host already has the page: a phone that reloaded shows 已送出 and not a fresh canvas.
 */
export type TaskMsg =
  | { type: 'task'; term: number; kind: 'write'; players: number; sent: boolean; remainingMs: number }
  | { type: 'task'; term: number; kind: StepKind; step: number; total: number; players: number; show: Show; sent: boolean; remainingMs: number }

/** Host to everyone: who has handed in the page for `step`, or the prompt in the write phase. */
export type ProgressMsg = { type: 'progress'; term: number; step: Slot; submitted: PlayerId[] }

/**
 * Host to everyone: the review is on page `page` of chain `chain`, with the content of that one page.
 * `total` is the number of chains, and every chain has `pageCount` pages (the prompt, then one per step).
 */
export type ReviewMsg = {
  type: 'review'
  term: number
  chain: number
  page: number
  total: number
  pageCount: number
  content: ReviewPage
}

/** Host to everyone: the last page of the last chain has been turned. */
export type EndMsg = { type: 'end'; term: number }

/** Host to everyone: the host started over. Players show the lobby roster again. */
export type LobbyMsg = { type: 'lobby'; term: number }

/** Every message on the wire. The union grows as the game gets more steps. */
export type Msg =
  | HostMsg
  | HelloMsg
  | RosterMsg
  | FullMsg
  | StartedMsg
  | PingMsg
  | PongMsg
  | SubmitMsg
  | TaskMsg
  | ProgressMsg
  | ReviewMsg
  | EndMsg
  | LobbyMsg

export type PeerEvent = { kind: 'join' | 'leave'; peer: string; user: string }

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

/** A player needs a valid id, a name that survives cleaning (the cleaned name is what gets kept) and an online flag. */
function parsePlayer(raw: unknown): Player | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { id, name, online } = raw as Record<string, unknown>
  const playerId = parsePlayerId(id)
  const clean = typeof name === 'string' ? cleanName(name) : null
  return playerId && clean && typeof online === 'boolean' ? { id: playerId, name: clean, online } : null
}

function parseShow(raw: unknown): Show | null {
  if (typeof raw !== 'object' || raw === null) return null
  const s = raw as Record<string, unknown>
  if (s.kind === 'word') return typeof s.word === 'string' && s.word ? { kind: 'word', word: s.word } : null
  if (s.kind !== 'drawing') return null
  const drawing = parseDrawing(s.drawing)
  return drawing ? { kind: 'drawing', drawing } : null
}

function parseSlot(raw: unknown): Slot | null {
  return raw === 'write' || isCount(raw) ? raw : null
}

function parsePrompt(raw: unknown): Prompt | null {
  if (typeof raw !== 'object' || raw === null) return null
  const p = raw as Record<string, unknown>
  if (p.kind === 'word') return typeof p.word === 'string' && p.word ? { kind: 'word', word: p.word } : null
  if (p.kind !== 'hand') return null
  const drawing = parseDrawing(p.drawing)
  return drawing ? { kind: 'hand', drawing } : null
}

function parseReviewPage(raw: unknown): ReviewPage | null {
  if (typeof raw !== 'object' || raw === null) return null
  const c = raw as Record<string, unknown>
  const by = typeof c.by === 'string' ? cleanName(c.by) : null
  if (!by) return null
  if (c.kind === 'prompt') {
    const prompt = parsePrompt(c.prompt)
    return prompt ? { kind: 'prompt', by, prompt } : null
  }
  if (c.kind !== 'draw' && c.kind !== 'guess') return null
  const drawing = parseDrawing(c.drawing)
  return drawing ? { kind: c.kind, by, drawing } : null
}

/** Parses anything that came off the wire once, at the edge. Malformed input is dropped. */
export function parseMsg(raw: unknown): Msg | null {
  if (typeof raw !== 'object' || raw === null) return null
  const m = raw as Record<string, unknown>
  switch (m.type) {
    case 'host':
      return isCount(m.term) && isCount(m.openedAt) ? { type: 'host', term: m.term, openedAt: m.openedAt } : null
    case 'hello': {
      const p = parsePlayer({ id: m.playerId, name: m.name, online: true })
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
    case 'started':
      return isCount(m.term) ? { type: 'started', term: m.term } : null
    case 'ping':
      return { type: 'ping' }
    case 'pong':
      return isCount(m.term) ? { type: 'pong', term: m.term } : null
    case 'submit': {
      const step = parseSlot(m.step)
      const drawing = parseDrawing(m.drawing)
      return step !== null && drawing ? { type: 'submit', step, drawing } : null
    }
    case 'task': {
      if (!isCount(m.term) || !isCount(m.players) || m.players < 1 || !isCount(m.remainingMs) || typeof m.sent !== 'boolean') return null
      if (m.kind === 'write') {
        return { type: 'task', term: m.term, kind: 'write', players: m.players, sent: m.sent, remainingMs: m.remainingMs }
      }
      const show = parseShow(m.show)
      if (!show || !isCount(m.total) || m.total > m.players || (m.kind !== 'draw' && m.kind !== 'guess')) return null
      if (!isCount(m.step) || m.step >= m.total) return null
      return { type: 'task', term: m.term, kind: m.kind, step: m.step, total: m.total, players: m.players, show, sent: m.sent, remainingMs: m.remainingMs }
    }
    case 'progress': {
      const step = parseSlot(m.step)
      if (!isCount(m.term) || step === null || !Array.isArray(m.submitted)) return null
      const submitted = m.submitted.flatMap((id) => parsePlayerId(id) ?? [])
      return submitted.length === m.submitted.length ? { type: 'progress', term: m.term, step, submitted } : null
    }
    case 'review': {
      const content = parseReviewPage(m.content)
      if (!content || !isCount(m.term) || !isCount(m.chain) || !isCount(m.page) || !isCount(m.total) || !isCount(m.pageCount)) return null
      if (m.chain >= m.total || m.page >= m.pageCount || m.pageCount > m.total + 1) return null
      // Page 0 is the prompt and page k is the page step k − 1 made, so the kind follows from the page number.
      if (content.kind !== (m.page === 0 ? 'prompt' : kindOf(m.page - 1))) return null
      return { type: 'review', term: m.term, chain: m.chain, page: m.page, total: m.total, pageCount: m.pageCount, content }
    }
    case 'end':
      return isCount(m.term) ? { type: 'end', term: m.term } : null
    case 'lobby':
      return isCount(m.term) ? { type: 'lobby', term: m.term } : null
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
