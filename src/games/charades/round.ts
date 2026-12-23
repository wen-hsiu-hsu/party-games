export type Outcome = 'correct' | 'skipped'
export type RoundResult = { word: string; outcome: Outcome }

export type RoundState =
  | { phase: 'setup' }
  | { phase: 'countdown'; deck: string[]; seconds: number }
  | {
      phase: 'playing'
      deck: string[]
      index: number
      results: RoundResult[]
      skipsLeft: number
      seconds: number
      endsAt: number
    }
  | { phase: 'ended'; results: RoundResult[] }

export type RoundAction =
  | {
      type: 'start'
      words: string[]
      seconds: number
      shuffle?: (words: string[]) => string[]
    }
  | { type: 'go'; now: number }
  | { type: 'correct' }
  | { type: 'skip' }
  | { type: 'timeUp' }
  | { type: 'reset' }

export const MAX_SKIPS = 3

export const initialRound: RoundState = { phase: 'setup' }

export function shuffled(words: string[]): string[] {
  const deck = [...words]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

export function score(results: RoundResult[]): number {
  return results.filter((result) => result.outcome === 'correct').length
}

export function roundReducer(state: RoundState, action: RoundAction): RoundState {
  switch (action.type) {
    case 'start': {
      if (action.words.length === 0) return state
      return {
        phase: 'countdown',
        deck: (action.shuffle ?? shuffled)(action.words),
        seconds: action.seconds,
      }
    }
    case 'go': {
      if (state.phase !== 'countdown') return state
      return {
        phase: 'playing',
        deck: state.deck,
        index: 0,
        results: [],
        skipsLeft: MAX_SKIPS,
        seconds: state.seconds,
        endsAt: action.now + state.seconds * 1000,
      }
    }
    case 'correct':
    case 'skip': {
      if (state.phase !== 'playing') return state
      const skipping = action.type === 'skip'
      if (skipping && state.skipsLeft === 0) return state
      const results: RoundResult[] = [
        ...state.results,
        { word: state.deck[state.index], outcome: skipping ? 'skipped' : 'correct' },
      ]
      const index = state.index + 1
      if (index >= state.deck.length) return { phase: 'ended', results }
      return { ...state, index, results, skipsLeft: state.skipsLeft - (skipping ? 1 : 0) }
    }
    case 'timeUp':
      return state.phase === 'playing' ? { phase: 'ended', results: state.results } : state
    case 'reset':
      return initialRound
  }
}
