import { chainOf, holderOf, kindOf, type StepKind } from './chain'
import type { Drawing } from './drawing'
import type { Player, PlayerId } from './player'

export type Prompt = { kind: 'word'; word: string }
/** A blank page is `drawing: []`. */
export type Page = { by: PlayerId; kind: StepKind; drawing: Drawing }
/** `pages[s]` is what step s added. */
export type Chain = { owner: PlayerId; prompt: Prompt; pages: Page[] }
export type Seconds = Record<StepKind, number>

/**
 * The host's game. Who has submitted is not stored: a chain whose pages reach past `step` has its page in.
 * In a review, chain `chain` is on page `page`: page 0 is the prompt and page k is `pages[k - 1]`, so 0 ≤ page ≤ n.
 */
export type Game =
  | { phase: 'step'; players: Player[]; chains: Chain[]; seconds: Seconds; step: number; endsAt: number }
  | { phase: 'review'; players: Player[]; chains: Chain[]; chain: number; page: number }
  | { phase: 'end'; players: Player[]; chains: Chain[] }

export type GameEvent =
  | { type: 'submit'; by: PlayerId; step: number; drawing: Drawing; now: number }
  | { type: 'tick'; now: number }
  | { type: 'next' }
  | { type: 'prev' }

/** What one player sees during a step. Step 0 shows the prompt; later steps show the page before. */
export type Show = { kind: 'word'; word: string } | { kind: 'drawing'; drawing: Drawing }
export type Task = { step: number; total: number; kind: StepKind; show: Show; endsAt: number }

/** One page of a review. `by` is the maker's name, copied in so a screen can label it without a roster. */
export type ReviewPage = { kind: 'prompt'; by: string; word: string } | { kind: StepKind; by: string; drawing: Drawing }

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

export function startGame(players: Player[], words: string[], seconds: Seconds, now: number): Game {
  const chains = players.map((p, i): Chain => ({ owner: p.id, prompt: { kind: 'word', word: words[i] }, pages: [] }))
  return { phase: 'step', players, chains, seconds, step: 0, endsAt: now + seconds.draw * 1000 }
}

type Running = Extract<Game, { phase: 'step' }>

function advance(g: Running, now: number): Game {
  const step = g.step + 1
  if (step === g.players.length) return { phase: 'review', players: g.players, chains: g.chains, chain: 0, page: 0 }
  return { ...g, step, endsAt: now + g.seconds[kindOf(step)] * 1000 }
}

const allIn = (g: Running) => g.chains.every((c) => c.pages.length > g.step)

/**
 * Every review position in reading order is one number: all pages of chain 0, then chain 1, …, then the end.
 * Flipping moves that number by one, so no boundary needs its own case.
 */
function flip(g: Game, delta: 1 | -1): Game {
  if (g.phase === 'step') return g
  const n = g.players.length
  const perChain = n + 1
  const end = n * perChain
  const at = g.phase === 'end' ? end : g.chain * perChain + g.page
  const to = at + delta
  if (to < 0 || to > end) return g
  if (to === end) return { phase: 'end', players: g.players, chains: g.chains }
  return { phase: 'review', players: g.players, chains: g.chains, chain: Math.floor(to / perChain), page: to % perChain }
}

export function reduce(g: Game, e: GameEvent): Game {
  if (e.type === 'next' || e.type === 'prev') return flip(g, e.type === 'next' ? 1 : -1)
  if (g.phase !== 'step') return g
  const n = g.players.length
  switch (e.type) {
    case 'submit': {
      const player = g.players.findIndex((p) => p.id === e.by)
      // Only the current step counts, once: a late page from the step before or a second tap changes nothing.
      if (e.step !== g.step || player === -1) return g
      const at = chainOf(player, g.step, n)
      if (g.chains[at].pages.length > g.step) return g
      const page: Page = { by: e.by, kind: kindOf(g.step), drawing: e.drawing }
      const next = { ...g, chains: g.chains.map((c, i) => (i === at ? { ...c, pages: [...c.pages, page] } : c)) }
      return allIn(next) ? advance(next, e.now) : next
    }
    case 'tick': {
      if (e.now < g.endsAt + GRACE_MS) return g
      const blank = (c: Chain, i: number): Chain =>
        c.pages.length > g.step
          ? c
          : { ...c, pages: [...c.pages, { by: g.players[holderOf(i, g.step, n)].id, kind: kindOf(g.step), drawing: [] }] }
      return advance({ ...g, chains: g.chains.map(blank) }, e.now)
    }
  }
}

/** Players whose page for the current step is in. */
export function submitted(g: Running): PlayerId[] {
  const n = g.players.length
  return g.chains.flatMap((c, i) => (c.pages.length > g.step ? [g.players[holderOf(i, g.step, n)].id] : []))
}

export function taskFor(g: Running, id: PlayerId): Task | null {
  const n = g.players.length
  const player = g.players.findIndex((p) => p.id === id)
  if (player === -1) return null
  const chain = g.chains[chainOf(player, g.step, n)]
  const show: Show =
    g.step === 0 ? { kind: 'word', word: chain.prompt.word } : { kind: 'drawing', drawing: chain.pages[g.step - 1].drawing }
  return { step: g.step, total: n, kind: kindOf(g.step), show, endsAt: g.endsAt }
}

/** What the review shows at (`chain`, `page`), read straight from the chain. */
export function reviewPage(g: Pick<Game, 'players' | 'chains'>, chain: number, page: number): ReviewPage {
  const c = g.chains[chain]
  const name = (id: PlayerId) => g.players.find((p) => p.id === id)!.name
  if (page === 0) return { kind: 'prompt', by: name(c.owner), word: c.prompt.word }
  const { by, kind, drawing } = c.pages[page - 1]
  return { kind, by: name(by), drawing }
}
