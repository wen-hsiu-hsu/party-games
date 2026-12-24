import { kindOf, type StepKind } from './chain'
import { parseDrawing, type Drawing } from './drawing'
import { pageCount, shiftOf, type Chain, type Game, type GameEvent, type Page, type Prompt, type ReviewPage, type Seconds, type Show, type Slot } from './game'
import type { HostInfo, HostState, Lineage } from './host'
import { cleanName, MAX_PLAYERS, parsePlayerId, type Player, type PlayerId } from './player'

/**
 * The host announces itself to every peer that joins, and to everyone every BEAT_MS (host.ts), so silence means it is gone.
 * `at` is the host's clock when it sent this.
 */
export type HostMsg = { type: 'host'; at: number } & HostInfo

/** Player to host, in answer to `host`. A player who reloads says hello again from the new connection. */
export type HelloMsg = { type: 'hello'; playerId: PlayerId; name: string }

/** Host to everyone: the lobby, host first. Once a game has started, every seat of it with who is online. */
export type RosterMsg = { type: 'roster'; term: number; players: Player[] }

/** Host to one peer whose `hello` found no free seat. */
export type FullMsg = { type: 'full'; term: number }

/** Host to one peer whose `hello` came from nobody in the game that already started. */
export type StartedMsg = { type: 'started'; term: number }

/**
 * A page back in the foreground asks whether it is still connected: a player asks its host, a host asks everyone.
 * Every page answers `pong` at once. No `pong` within `PONG_MS` (foreground.ts) and the page reloads.
 */
export type PingMsg = { type: 'ping' }

/** The answer to `ping`, to the one who asked. */
export type PongMsg = { type: 'pong' }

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
 * `seq` counts the host's `review` messages in send order. A page that is too big for one frame travels in parts, and a
 * smaller message sent after it can arrive first, so the receiver puts them back in order by `seq`.
 */
export type ReviewMsg = {
  type: 'review'
  term: number
  seq: number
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

/**
 * Host to the players in line to take over (HOLDERS in host.ts): a copy of its state, kept for a handover and never shown.
 * `seq` numbers the events of one term, so a player notices one it missed. `at` is the host's clock when it sent this.
 * `resume` is a new host telling how it took over from the copy numbered `base` of the term before (host.ts `resume`).
 */
export type ReplicaMsg =
  | { type: 'replica'; term: number; seq: number; at: number; kind: 'full'; state: HostState }
  | { type: 'replica'; term: number; seq: number; at: number; kind: 'event'; event: GameEvent }
  | {
      type: 'replica'
      term: number
      seq: number
      at: number
      kind: 'resume'
      base: number
      host: Player
      lastAt: number
      now: number
      page: Drawing | null
    }

/** Player to host: my copy has a gap, send the whole state. */
export type SyncMsg = { type: 'sync' }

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
  | ReplicaMsg
  | SyncMsg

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

/** One to MAX_PLAYERS players, every one of them valid. */
function parsePlayers(raw: unknown): Player[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_PLAYERS) return null
  const players = raw.flatMap((p) => parsePlayer(p) ?? [])
  return players.length === raw.length ? players : null
}

const parseLineage = (raw: unknown): Lineage | null =>
  typeof raw === 'string' && /^[0-9a-f]{16}$/.test(raw) ? (raw as Lineage) : null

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

function parseSeconds(raw: unknown): Seconds | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { draw, guess } = raw as Record<string, unknown>
  return isCount(draw) && isCount(guess) && draw > 0 && guess > 0 ? { draw, guess } : null
}

function parsePage(raw: unknown): Page | null {
  if (typeof raw !== 'object' || raw === null) return null
  const p = raw as Record<string, unknown>
  const by = parsePlayerId(p.by)
  const drawing = parseDrawing(p.drawing)
  return by && drawing && (p.kind === 'draw' || p.kind === 'guess') ? { by, kind: p.kind, drawing } : null
}

/** `n` chains, each holding one of the page counts in `pages`. */
function parseChains(raw: unknown, n: number, pages: readonly number[]): Chain[] | null {
  if (!Array.isArray(raw) || raw.length !== n) return null
  const chains = raw.flatMap((c): Chain[] => {
    if (typeof c !== 'object' || c === null) return []
    const { owner: rawOwner, prompt: rawPrompt, pages: rawPages } = c as Record<string, unknown>
    const owner = parsePlayerId(rawOwner)
    const prompt = parsePrompt(rawPrompt)
    if (!owner || !prompt || !Array.isArray(rawPages) || !pages.includes(rawPages.length)) return []
    const list = rawPages.flatMap((p) => parsePage(p) ?? [])
    return list.length === rawPages.length ? [{ owner, prompt, pages: list }] : []
  })
  return chains.length === n ? chains : null
}

/** The chains of a finished game: one page per step, so `n − shift` each, with the shift the prompts give. */
function parseDone(raw: unknown, n: number): Chain[] | null {
  const chains = parseChains(raw, n, [n - 1, n])
  const steps = chains && n - shiftOf(chains.map((c) => c.prompt))
  return chains && chains.every((c) => c.pages.length === steps) ? chains : null
}

/** A whole game, as a replica carries it. Chain lengths have to fit the phase, so the reducer can trust them. */
function parseGame(raw: unknown): Game | null {
  if (typeof raw !== 'object' || raw === null) return null
  const g = raw as Record<string, unknown>
  const players = parsePlayers(g.players)
  if (!players) return null
  const n = players.length
  switch (g.phase) {
    case 'write': {
      const seconds = parseSeconds(g.seconds)
      if (!seconds || !isCount(g.endsAt) || !Array.isArray(g.written) || g.written.length !== n) return null
      // parseDrawing hands back the array it checked, so a list that passes can be used as it is.
      if (!g.written.every((d) => d === null || parseDrawing(d))) return null
      return { phase: 'write', players, seconds, endsAt: g.endsAt, written: g.written as (Drawing | null)[] }
    }
    case 'step': {
      const seconds = parseSeconds(g.seconds)
      if (!seconds || !isCount(g.endsAt) || !isCount(g.step) || !isCount(g.shift) || g.step >= n - g.shift) return null
      const chains = parseChains(g.chains, n, [g.step, g.step + 1])
      // The shift is what the prompts make of it, as in startGame; a snapshot that says otherwise is not one this game made.
      if (!chains || g.shift !== shiftOf(chains.map((c) => c.prompt))) return null
      return { phase: 'step', players, chains, seconds, step: g.step, shift: g.shift, endsAt: g.endsAt }
    }
    case 'review': {
      const chains = parseDone(g.chains, n)
      if (!chains || !isCount(g.chain) || !isCount(g.page) || g.chain >= n || g.page >= pageCount({ chains })) return null
      return { phase: 'review', players, chains, chain: g.chain, page: g.page }
    }
    case 'end': {
      const chains = parseDone(g.chains, n)
      return chains ? { phase: 'end', players, chains } : null
    }
    default:
      return null
  }
}

function parseEvent(raw: unknown): GameEvent | null {
  if (typeof raw !== 'object' || raw === null) return null
  const e = raw as Record<string, unknown>
  switch (e.type) {
    case 'submit': {
      const by = parsePlayerId(e.by)
      const step = parseSlot(e.step)
      const drawing = parseDrawing(e.drawing)
      return by && step !== null && drawing && isCount(e.now) ? { type: 'submit', by, step, drawing, now: e.now } : null
    }
    case 'tick':
      return isCount(e.now) ? { type: 'tick', now: e.now } : null
    case 'presence': {
      const id = parsePlayerId(e.id)
      return id && typeof e.online === 'boolean' && isCount(e.now) ? { type: 'presence', id, online: e.online, now: e.now } : null
    }
    case 'next':
    case 'prev':
      return { type: e.type }
    default:
      return null
  }
}

function parseState(raw: unknown): HostState | null {
  if (typeof raw !== 'object' || raw === null) return null
  const s = raw as Record<string, unknown>
  const lineage = parseLineage(s.lineage)
  const host = parsePlayerId(s.host)
  const lobby = parsePlayers(s.lobby)
  const game = s.game === null ? null : parseGame(s.game)
  if (!lineage || !host || !lobby || !isCount(s.openedAt) || !isCount(s.term) || (s.game !== null && !game)) return null
  return { lineage, openedAt: s.openedAt, term: s.term, host, lobby, game }
}

/** Parses anything that came off the wire once, at the edge. Malformed input is dropped. */
export function parseMsg(raw: unknown): Msg | null {
  if (typeof raw !== 'object' || raw === null) return null
  const m = raw as Record<string, unknown>
  switch (m.type) {
    case 'host': {
      const lineage = parseLineage(m.lineage)
      const playerId = parsePlayerId(m.playerId)
      if (!lineage || !playerId || !isCount(m.term) || !isCount(m.openedAt) || !isCount(m.at)) return null
      return { type: 'host', term: m.term, lineage, openedAt: m.openedAt, playerId, at: m.at }
    }
    case 'hello': {
      const p = parsePlayer({ id: m.playerId, name: m.name, online: true })
      return p ? { type: 'hello', playerId: p.id, name: p.name } : null
    }
    case 'roster': {
      const players = parsePlayers(m.players)
      return isCount(m.term) && players ? { type: 'roster', term: m.term, players } : null
    }
    case 'full':
      return isCount(m.term) ? { type: 'full', term: m.term } : null
    case 'started':
      return isCount(m.term) ? { type: 'started', term: m.term } : null
    case 'ping':
      return { type: 'ping' }
    case 'pong':
      return { type: 'pong' }
    case 'sync':
      return { type: 'sync' }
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
      if (!content || !isCount(m.term) || !isCount(m.seq) || !isCount(m.chain) || !isCount(m.page) || !isCount(m.total) || !isCount(m.pageCount)) return null
      if (m.chain >= m.total || m.page >= m.pageCount || m.pageCount > m.total + 1) return null
      // Page 0 is the prompt and page k is the page step k − 1 made, so the kind follows from the page number.
      if (content.kind !== (m.page === 0 ? 'prompt' : kindOf(m.page - 1))) return null
      return { type: 'review', term: m.term, seq: m.seq, chain: m.chain, page: m.page, total: m.total, pageCount: m.pageCount, content }
    }
    case 'end':
      return isCount(m.term) ? { type: 'end', term: m.term } : null
    case 'lobby':
      return isCount(m.term) ? { type: 'lobby', term: m.term } : null
    case 'replica': {
      if (!isCount(m.term) || !isCount(m.seq) || !isCount(m.at)) return null
      const base = { type: 'replica', term: m.term, seq: m.seq, at: m.at } as const
      if (m.kind === 'event') {
        const event = parseEvent(m.event)
        return event ? { ...base, kind: 'event', event } : null
      }
      if (m.kind === 'resume') {
        const host = parsePlayer(m.host)
        const page = m.page === null ? null : parseDrawing(m.page)
        if (!host || m.term < 1 || !isCount(m.base) || !isCount(m.lastAt) || !isCount(m.now) || (m.page !== null && !page)) return null
        return { ...base, kind: 'resume', base: m.base, host, lastAt: m.lastAt, now: m.now, page }
      }
      const state = m.kind === 'full' ? parseState(m.state) : null
      return state && state.term === m.term ? { ...base, kind: 'full', state } : null
    }
    default:
      return null
  }
}
