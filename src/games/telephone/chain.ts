// Who holds which chain at which step, as arithmetic. Chain i belongs to players[i]; n is the number of players.

export type StepKind = 'draw' | 'guess'

/**
 * The player index holding chain `chain` at step `step`. Over steps 0…n−1 that is every player once; step n is the owner again.
 * A game with a shift passes `step + shift`: the owner already had their turn, so the chain starts with the next player.
 */
export const holderOf = (chain: number, step: number, n: number): number => (chain + step) % n

/** The chain index player `player` holds at step `step`. The inverse of `holderOf`. */
export const chainOf = (player: number, step: number, n: number): number => (((player - step) % n) + n) % n

/** Even steps draw, odd steps guess. Step 0 draws the prompt. */
export const kindOf = (step: number): StepKind => (step % 2 === 0 ? 'draw' : 'guess')
