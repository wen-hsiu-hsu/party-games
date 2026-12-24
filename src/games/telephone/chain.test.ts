import { describe, expect, it } from 'vitest'
import { chainOf, holderOf, kindOf } from './chain'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

describe.each(range(8).map((i) => i + 3))('chain rotation, %i players', (n) => {
  it('passes every chain through every player exactly once in n steps', () => {
    for (const chain of range(n)) {
      const holders = range(n).map((step) => holderOf(chain, step, n))
      expect(new Set(holders).size).toBe(n)
      expect(holders[0]).toBe(chain)
    }
  })

  it('gives every player exactly one chain at every step', () => {
    for (const step of range(n)) {
      const held = range(n).map((player) => chainOf(player, step, n))
      expect(new Set(held).size).toBe(n)
    }
  })

  it('returns each chain to its owner after the last step', () => {
    for (const chain of range(n)) expect(holderOf(chain, n, n)).toBe(chain)
  })

  it('agrees in both directions', () => {
    for (const step of range(n)) {
      for (const chain of range(n)) expect(chainOf(holderOf(chain, step, n), step, n)).toBe(chain)
    }
  })

  it('hands each chain to the next player, so a player always receives from the one before', () => {
    for (const step of range(n - 1)) {
      for (const chain of range(n)) expect(holderOf(chain, step + 1, n)).toBe((holderOf(chain, step, n) + 1) % n)
    }
  })
})

describe.each(range(8).map((i) => i + 3))('chain rotation with a shift of 1, %i players', (n) => {
  const steps = n - 1

  it('starts every chain with the next player and visits each other player once, never the owner', () => {
    for (const chain of range(n)) {
      const holders = range(steps).map((step) => holderOf(chain, step + 1, n))
      expect(holders[0]).toBe((chain + 1) % n)
      expect(holders).not.toContain(chain)
      expect(new Set([chain, ...holders]).size).toBe(n)
    }
  })

  it('gives every player a chain of their own at every step, never their own', () => {
    for (const step of range(steps)) {
      const held = range(n).map((player) => chainOf(player, step + 1, n))
      expect(new Set(held).size).toBe(n)
      held.forEach((chain, player) => expect(chain).not.toBe(player))
    }
  })
})

describe('kindOf', () => {
  it('draws on even steps and guesses on odd ones', () => {
    expect(range(6).map(kindOf)).toEqual(['draw', 'guess', 'draw', 'guess', 'draw', 'guess'])
  })
})
