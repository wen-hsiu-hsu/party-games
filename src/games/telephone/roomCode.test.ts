import { describe, expect, it } from 'vitest'
import { parseRoomCode, randomRoomCode } from './roomCode'

describe('randomRoomCode', () => {
  it('is always four digits', () => {
    for (let i = 0; i < 2000; i++) expect(randomRoomCode()).toMatch(/^\d{4}$/)
  })

  it('is not stuck on one value', () => {
    const seen = new Set(Array.from({ length: 200 }, randomRoomCode))
    expect(seen.size).toBeGreaterThan(100)
  })

  it('round-trips through parseRoomCode', () => {
    for (let i = 0; i < 200; i++) {
      const code = randomRoomCode()
      expect(parseRoomCode(code)).toBe(code)
    }
  })
})

describe('parseRoomCode', () => {
  it('accepts four digits, including leading zeros', () => {
    expect(parseRoomCode('0042')).toBe('0042')
    expect(parseRoomCode('1234')).toBe('1234')
  })

  it('ignores surrounding whitespace', () => {
    expect(parseRoomCode(' 1234 ')).toBe('1234')
  })

  it.each(['123', '12345', '12a4', '', '    ', '12 34', '１２３４', '-123'])('rejects %j', (input) => {
    expect(parseRoomCode(input)).toBeNull()
  })
})
