import { parseDrawing, type Drawing } from './drawing'
import type { Slot } from './game'
import type { RoomCode } from './roomCode'

// One draft per room, and it says which step (or the write phase) it belongs to, so a new step starts clean.
const key = (room: RoomCode) => `telephone.draft.${room}`
// The pages this tab handed in during the game in that room, by slot.
const sentKey = (room: RoomCode) => `telephone.sent.${room}`

function read(k: string): Record<string, unknown> | null {
  try {
    const raw = sessionStorage.getItem(k)
    const saved: unknown = raw === null ? null : JSON.parse(raw)
    return typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function write(k: string, value: unknown): void {
  try {
    sessionStorage.setItem(k, JSON.stringify(value))
  } catch {
    // storage full or unavailable: what was kept is lost on reload, nothing else breaks
  }
}

/**
 * Keeps the drawing a player has not sent yet in this tab's sessionStorage. A reload (which is how a phone gets its
 * connection back after a lock) restores it when the same step comes again.
 */
export function saveDraft(room: RoomCode, slot: Slot, drawing: Drawing): void {
  write(key(room), { slot, drawing })
}

/** The saved drawing for `slot`, or a blank one when there is none or it was for another step. */
export function loadDraft(room: RoomCode, slot: Slot): Drawing {
  const saved = read(key(room))
  return saved?.slot === slot ? (parseDrawing(saved.drawing) ?? []) : []
}

/**
 * Keeps a page this tab handed in. The host it went to may drop before passing it on; when a new host then asks for that
 * step again, the page is sent again instead of being lost.
 */
export function saveSent(room: RoomCode, slot: Slot, drawing: Drawing): void {
  write(sentKey(room), { ...read(sentKey(room)), [slot]: drawing })
}

/** The page this tab handed in for `slot` in this game, or null. */
export function loadSent(room: RoomCode, slot: Slot): Drawing | null {
  return parseDrawing(read(sentKey(room))?.[slot])
}

/** The game is over for writing: nothing is left to restore, and the next game must not find this one's drawings. */
export function clearDraft(room: RoomCode): void {
  try {
    sessionStorage.removeItem(key(room))
    sessionStorage.removeItem(sentKey(room))
  } catch {
    // nothing to clear
  }
}
