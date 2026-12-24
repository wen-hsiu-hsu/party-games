import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearDraft, loadDraft, loadSent, saveDraft, saveSent } from './draft'
import type { Drawing } from './drawing'
import type { RoomCode } from './roomCode'

const room = '4821' as RoomCode
const drawing: Drawing = [
  { color: 1, size: 2, erase: false, pts: [0, 0, 500, 500, 1000, 1000] },
  { color: 3, size: 0, erase: true, pts: [10, 20] },
]

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('draft', () => {
  it('gives back what was saved for the same step, so a reload does not lose the drawing', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    saveDraft(room, 2, drawing)
    expect(loadDraft(room, 2)).toEqual(drawing)
  })

  it('keeps the write phase apart from step 0', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    saveDraft(room, 'write', drawing)
    expect(loadDraft(room, 'write')).toEqual(drawing)
    expect(loadDraft(room, 0)).toEqual([])
  })

  it('starts a different step clean, and a new save replaces the old step\'s draft', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    saveDraft(room, 1, drawing)
    expect(loadDraft(room, 2)).toEqual([])
    saveDraft(room, 2, [])
    expect(loadDraft(room, 1)).toEqual([])
  })

  it('keeps each room apart', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    saveDraft(room, 1, drawing)
    expect(loadDraft('1234' as RoomCode, 1)).toEqual([])
  })

  it('is gone after it is cleared', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    saveDraft(room, 1, drawing)
    clearDraft(room)
    expect(loadDraft(room, 1)).toEqual([])
  })

  it.each([
    ['not JSON', 'oops'],
    ['null', 'null'],
    ['a number', '7'],
    ['a draft without a drawing', JSON.stringify({ slot: 1 })],
    ['a draft with a bad stroke', JSON.stringify({ slot: 1, drawing: [{ color: 99, size: 0, erase: false, pts: [1, 1] }] })],
  ])('comes back blank from %s', (_name, raw) => {
    vi.stubGlobal('sessionStorage', fakeStorage({ [`telephone.draft.${room}`]: raw }))
    expect(loadDraft(room, 1)).toEqual([])
  })

  it('does not break the game when storage is unavailable', () => {
    const broken = () => {
      throw new Error('denied')
    }
    vi.stubGlobal('sessionStorage', { getItem: broken, setItem: broken, removeItem: broken })
    expect(() => saveDraft(room, 1, drawing)).not.toThrow()
    expect(loadDraft(room, 1)).toEqual([])
    expect(() => clearDraft(room)).not.toThrow()
  })
})

describe('pages handed in', () => {
  it('keeps every slot of the game, so a new host that is a step behind still gets the right page', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    saveSent(room, 'write', [])
    saveSent(room, 2, drawing)
    saveSent(room, 3, [drawing[0]])
    expect(loadSent(room, 'write')).toEqual([])
    expect(loadSent(room, 2)).toEqual(drawing)
    expect(loadSent(room, 3)).toEqual([drawing[0]])
    expect(loadSent(room, 0)).toBeNull()
  })

  it('keeps each room apart and does not touch the draft', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    saveDraft(room, 2, [drawing[1]])
    saveSent(room, 2, drawing)
    expect(loadSent('1234' as RoomCode, 2)).toBeNull()
    expect(loadDraft(room, 2)).toEqual([drawing[1]])
  })

  it('is gone with the draft once the game is over, so the next game cannot send an old page', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    saveSent(room, 0, drawing)
    clearDraft(room)
    expect(loadSent(room, 0)).toBeNull()
  })

  it.each([
    ['not JSON', 'oops'],
    ['a list', '[1]'],
    ['a bad stroke', JSON.stringify({ 1: [{ color: 99, size: 0, erase: false, pts: [1, 1] }] })],
  ])('has nothing to send from %s', (_name, raw) => {
    vi.stubGlobal('sessionStorage', fakeStorage({ [`telephone.sent.${room}`]: raw }))
    expect(loadSent(room, 1)).toBeNull()
  })

  it('does not break the game when storage is unavailable', () => {
    const broken = () => {
      throw new Error('denied')
    }
    vi.stubGlobal('sessionStorage', { getItem: broken, setItem: broken, removeItem: broken })
    expect(() => saveSent(room, 1, drawing)).not.toThrow()
    expect(loadSent(room, 1)).toBeNull()
  })
})
