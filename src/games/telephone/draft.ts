import { parseDrawing, type Drawing } from './drawing'
import type { Slot } from './game'
import type { RoomCode } from './roomCode'

// One draft per room, and it says which step (or the write phase) it belongs to, so a new step starts clean.
const key = (room: RoomCode) => `telephone.draft.${room}`

/**
 * Keeps the drawing a player has not sent yet in this tab's sessionStorage. A reload (which is how a phone gets its
 * connection back after a lock) restores it when the same step comes again.
 */
export function saveDraft(room: RoomCode, slot: Slot, drawing: Drawing): void {
  try {
    sessionStorage.setItem(key(room), JSON.stringify({ slot, drawing }))
  } catch {
    // storage full or unavailable: the draft is lost on reload, nothing else breaks
  }
}

/** The saved drawing for `slot`, or a blank one when there is none or it was for another step. */
export function loadDraft(room: RoomCode, slot: Slot): Drawing {
  try {
    const raw = sessionStorage.getItem(key(room))
    const saved: unknown = raw === null ? null : JSON.parse(raw)
    if (typeof saved !== 'object' || saved === null) return []
    const { slot: at, drawing } = saved as Record<string, unknown>
    return at === slot ? (parseDrawing(drawing) ?? []) : []
  } catch {
    return []
  }
}

/** The game moved on to the review: nothing is left to restore, and the next game must not find this one's last drawing. */
export function clearDraft(room: RoomCode): void {
  try {
    sessionStorage.removeItem(key(room))
  } catch {
    // nothing to clear
  }
}
