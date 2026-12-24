import { chainOf, holderOf, kindOf, type StepKind } from './chain'
import type { Drawing } from './drawing'
import type { Player, PlayerId } from './player'

/** What a chain starts from: a word out of a bank, or a prompt its owner wrote on the canvas. A blank one is `drawing: []`. */
export type Prompt = { kind: 'word'; word: string } | { kind: 'hand'; drawing: Drawing }
/** A blank page is `drawing: []`. */
export type Page = { by: PlayerId; kind: StepKind; drawing: Drawing }
/** `pages[s]` is what step s added. */
export type Chain = { owner: PlayerId; prompt: Prompt; pages: Page[] }
export type Seconds = Record<StepKind, number>

/**
 * The host's game. Who has submitted a step is not stored: a chain whose pages reach past `step` has its page in.
 * A player whose connection is gone keeps their seat with `online: false`; a step moves on once every online player is in.
 * The write phase of 自己出題 comes before step 0; `written[i]` is player i's prompt, or null while it is not in.
 * A prompt written by hand counts as its writer's turn on their own chain, so `shift` is 1 there and the chain only
 * visits the other players: `n − shift` steps, step s of chain i held by player i + s + shift. Bank mode has shift 0.
 * In a review, chain `chain` is on page `page`: page 0 is the prompt and page k is `pages[k - 1]`, so 0 ≤ page < `pageCount`.
 */
export type Game =
  | { phase: 'write'; players: Player[]; seconds: Seconds; endsAt: number; written: (Drawing | null)[] }
  | { phase: 'step'; players: Player[]; chains: Chain[]; seconds: Seconds; step: number; shift: number; endsAt: number }
  | { phase: 'review'; players: Player[]; chains: Chain[]; chain: number; page: number }
  | { phase: 'end'; players: Player[]; chains: Chain[] }

/** What a submit is for: the write phase, or a step. A submit for any other slot than the one running changes nothing. */
export type Slot = 'write' | number

export type GameEvent =
  | { type: 'submit'; by: PlayerId; step: Slot; drawing: Drawing; now: number }
  | { type: 'tick'; now: number }
  | { type: 'presence'; id: PlayerId; online: boolean; now: number }
  | { type: 'next' }
  | { type: 'prev' }

/** What one player sees during a step. Step 0 shows the prompt; later steps show the page before. */
export type Show = { kind: 'word'; word: string } | { kind: 'drawing'; drawing: Drawing }
/**
 * What one player does now. Writing a prompt has no step number and nothing to look at.
 * `total` is the number of steps, `players` the number of people in the game.
 * `sent` is true when the host already has this player's page, so a phone that comes back shows 已送出 and not a fresh canvas.
 */
export type Task =
  | { kind: 'write'; players: number; sent: boolean; endsAt: number }
  | { kind: StepKind; step: number; total: number; players: number; show: Show; sent: boolean; endsAt: number }

/** One page of a review. `by` is the maker's name, copied in so a screen can label it without a roster. */
export type ReviewPage = { kind: 'prompt'; by: string; prompt: Prompt } | { kind: StepKind; by: string; drawing: Drawing }

export const DEFAULT_SECONDS: Seconds = { draw: 90, guess: 60 }
/** Phones submit on their own at the deadline; the host waits this long for those submissions before filling blanks. */
export const GRACE_MS = 3000

/** `count` distinct words from `words`, in random order. The caller makes sure there are enough. */
export function pickWords(words: readonly string[], count: number, random = Math.random): string[] {
  const pool = [...words]
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (pool.length - i))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, count)
}

/** 1 when every prompt was written by hand, 0 for the word bank: the one rule that sets a game's shift. */
export const shiftOf = (prompts: readonly Prompt[]): number => (prompts.every((p) => p.kind === 'hand') ? 1 : 0)

/** `prompts[i]` is the prompt of player i's chain. Hand-written prompts shift the rotation by one. */
export function startGame(players: Player[], prompts: Prompt[], seconds: Seconds, now: number): Game {
  const chains = players.map((p, i): Chain => ({ owner: p.id, prompt: prompts[i], pages: [] }))
  return { phase: 'step', players, chains, seconds, step: 0, shift: shiftOf(prompts), endsAt: now + seconds.draw * 1000 }
}

/** Writing takes as long as a guess step. */
export function startWrite(players: Player[], seconds: Seconds, now: number): Game {
  return { phase: 'write', players, seconds, endsAt: now + seconds.guess * 1000, written: players.map(() => null) }
}

type Running = Extract<Game, { phase: 'step' }>
type Writing = Extract<Game, { phase: 'write' }>
/** A game that is waiting for pages from its players. */
type Active = Running | Writing

/** `'write'` in the write phase, else the step. Reads a running game and a task alike. */
export const slotOf = (x: Active | Task): Slot => ('step' in x ? x.step : 'write')

/** Where the rotation stands: the shift moves every chain on by the writer's turn. */
const turn = (g: Running) => g.step + g.shift

function advance(g: Running, now: number): Game {
  const step = g.step + 1
  if (step === g.players.length - g.shift) return { phase: 'review', players: g.players, chains: g.chains, chain: 0, page: 0 }
  return { ...g, step, endsAt: now + g.seconds[kindOf(step)] * 1000 }
}

const hasPage = (g: Running, c: Chain) => c.pages.length > g.step

/** True while the page of a player who is online is still missing. Offline players are not waited for. */
const waiting = (g: Running) => g.chains.some((c, i) => !hasPage(g, c) && g.players[holderOf(i, turn(g), g.players.length)].online)

/** Gives every chain still missing its page for this step a blank one, made by whoever holds it. */
function fillBlanks(g: Running): Running {
  const n = g.players.length
  const blank = (c: Chain, i: number): Chain =>
    hasPage(g, c) ? c : { ...c, pages: [...c.pages, { by: g.players[holderOf(i, turn(g), n)].id, kind: kindOf(g.step), drawing: [] }] }
  return { ...g, chains: g.chains.map(blank) }
}

/** Moves a step, or the write phase, on as soon as nobody online is missing. One rule for a submit and for someone leaving. */
function settle(g: Running | Writing, now: number): Game {
  if (g.phase === 'step') return waiting(g) ? g : advance(fillBlanks(g), now)
  return g.written.every((d, i) => d !== null || !g.players[i].online) ? leaveWrite(g, g.written, now) : g
}

/** Pages in each chain of a finished game: the prompt, then one per step. */
export const pageCount = (g: { chains: Chain[] }): number => g.chains[0].pages.length + 1

/**
 * Every review position in reading order is one number: all pages of chain 0, then chain 1, …, then the end.
 * Flipping moves that number by one, so no boundary needs its own case.
 */
function flip(g: Game, delta: 1 | -1): Game {
  if (g.phase === 'step' || g.phase === 'write') return g
  const n = g.players.length
  const perChain = pageCount(g)
  const end = n * perChain
  const at = g.phase === 'end' ? end : g.chain * perChain + g.page
  const to = at + delta
  if (to < 0 || to > end) return g
  if (to === end) return { phase: 'end', players: g.players, chains: g.chains }
  return { phase: 'review', players: g.players, chains: g.chains, chain: Math.floor(to / perChain), page: to % perChain }
}

/** Leaves the write phase with every prompt as written, blank for whoever wrote nothing. */
function leaveWrite(g: Writing, written: (Drawing | null)[], now: number): Game {
  const prompts = written.map((drawing): Prompt => ({ kind: 'hand', drawing: drawing ?? [] }))
  return startGame(g.players, prompts, g.seconds, now)
}

function write(g: Writing, e: GameEvent): Game {
  if (e.type === 'tick') return e.now < g.endsAt + GRACE_MS ? g : leaveWrite(g, g.written, e.now)
  if (e.type !== 'submit') return g
  const player = g.players.findIndex((p) => p.id === e.by)
  if (e.step !== 'write' || player === -1 || g.written[player] !== null) return g
  return settle({ ...g, written: g.written.with(player, e.drawing) }, e.now)
}

function presence(g: Game, e: Extract<GameEvent, { type: 'presence' }>): Game {
  const at = g.players.findIndex((p) => p.id === e.id)
  if (at === -1 || g.players[at].online === e.online) return g
  const next = { ...g, players: g.players.with(at, { ...g.players[at], online: e.online }) }
  return next.phase === 'step' || next.phase === 'write' ? settle(next, e.now) : next
}

export function reduce(g: Game, e: GameEvent): Game {
  if (e.type === 'next' || e.type === 'prev') return flip(g, e.type === 'next' ? 1 : -1)
  if (e.type === 'presence') return presence(g, e)
  if (g.phase === 'write') return write(g, e)
  if (g.phase !== 'step') return g
  const n = g.players.length
  switch (e.type) {
    case 'submit': {
      const player = g.players.findIndex((p) => p.id === e.by)
      // Only the current step counts, once: a late page from the step before or a second tap changes nothing.
      if (e.step !== g.step || player === -1) return g
      const at = chainOf(player, turn(g), n)
      if (g.chains[at].pages.length > g.step) return g
      const page: Page = { by: e.by, kind: kindOf(g.step), drawing: e.drawing }
      return settle({ ...g, chains: g.chains.map((c, i) => (i === at ? { ...c, pages: [...c.pages, page] } : c)) }, e.now)
    }
    case 'tick':
      return e.now < g.endsAt + GRACE_MS ? g : advance(fillBlanks(g), e.now)
  }
}

/** Players whose page for the current step, or whose prompt in the write phase, is in. */
export function submitted(g: Active): PlayerId[] {
  if (g.phase === 'write') return g.players.filter((_, i) => g.written[i] !== null).map((p) => p.id)
  const n = g.players.length
  return g.chains.flatMap((c, i) => (c.pages.length > g.step ? [g.players[holderOf(i, turn(g), n)].id] : []))
}

export function taskFor(g: Active, id: PlayerId): Task | null {
  const n = g.players.length
  const player = g.players.findIndex((p) => p.id === id)
  if (player === -1) return null
  if (g.phase === 'write') return { kind: 'write', players: n, sent: g.written[player] !== null, endsAt: g.endsAt }
  const chain = g.chains[chainOf(player, turn(g), n)]
  const { prompt } = chain
  const first: Show = prompt.kind === 'word' ? { kind: 'word', word: prompt.word } : { kind: 'drawing', drawing: prompt.drawing }
  const show: Show = g.step === 0 ? first : { kind: 'drawing', drawing: chain.pages[g.step - 1].drawing }
  return { step: g.step, total: n - g.shift, players: n, kind: kindOf(g.step), show, sent: hasPage(g, chain), endsAt: g.endsAt }
}

/** True when `id` has a seat in the game. Anyone else who says hello once it has started is turned away. */
export const seated = (g: Game, id: PlayerId): boolean => g.players.some((p) => p.id === id)

/** What the review shows at (`chain`, `page`), read straight from the chain. */
export function reviewPage(g: { players: Player[]; chains: Chain[] }, chain: number, page: number): ReviewPage {
  const c = g.chains[chain]
  const name = (id: PlayerId) => g.players.find((p) => p.id === id)!.name
  if (page === 0) return { kind: 'prompt', by: name(c.owner), prompt: c.prompt }
  const { by, kind, drawing } = c.pages[page - 1]
  return { kind, by: name(by), drawing }
}
