import { chainOf, holderOf, kindOf, type StepKind } from './chain'
import type { Drawing } from './drawing'
import type { Player, PlayerId } from './player'

export type Prompt = { kind: 'word'; word: string }
/** A blank page is `drawing: []`. */
export type Page = { by: PlayerId; kind: StepKind; drawing: Drawing }
/** `pages[s]` is what step s added. */
export type Chain = { owner: PlayerId; prompt: Prompt; pages: Page[] }
export type Seconds = Record<StepKind, number>

/** The host's game. Who has submitted is not stored: a chain whose pages reach past `step` has its page in. */
export type Game =
  | { phase: 'step'; players: Player[]; chains: Chain[]; seconds: Seconds; step: number; endsAt: number }
  | { phase: 'done'; players: Player[]; chains: Chain[] }

export type GameEvent =
  | { type: 'submit'; by: PlayerId; step: number; drawing: Drawing; now: number }
  | { type: 'tick'; now: number }

/** What one player sees during a step. Step 0 shows the prompt; later steps show the page before. */
export type Show = { kind: 'word'; word: string } | { kind: 'drawing'; drawing: Drawing }
export type Task = { step: number; total: number; kind: StepKind; show: Show; endsAt: number }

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
  if (step === g.players.length) return { phase: 'done', players: g.players, chains: g.chains }
  return { ...g, step, endsAt: now + g.seconds[kindOf(step)] * 1000 }
}

const allIn = (g: Running) => g.chains.every((c) => c.pages.length > g.step)

export function reduce(g: Game, e: GameEvent): Game {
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
