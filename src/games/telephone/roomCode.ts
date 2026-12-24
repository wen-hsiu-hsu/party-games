export type RoomCode = string & { readonly __brand: 'RoomCode' }

/** Four digits with leading zeros allowed, so the phone shows a numeric keypad. */
export function randomRoomCode(): RoomCode {
  const [n] = crypto.getRandomValues(new Uint32Array(1))
  return String(n % 10000).padStart(4, '0') as RoomCode
}

export function parseRoomCode(s: string): RoomCode | null {
  const trimmed = s.trim()
  return /^\d{4}$/.test(trimmed) ? (trimmed as RoomCode) : null
}
