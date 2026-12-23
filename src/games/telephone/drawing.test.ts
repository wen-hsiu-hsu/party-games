import { describe, expect, it } from 'vitest'
import { addPoint, drawAll, edit, MIN_STEP, parseDrawing, SIZES, toUnit, type Drawing } from './drawing'

const line = (color = 0): Drawing[number] => ({ color, size: 1, erase: false, pts: [100, 100, 900, 1000] })

// Records every call and property write, standing in for a 2D context.
function recorder() {
  const calls: (string | number)[][] = []
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_, key: string) => (...args: number[]) => calls.push([key, ...args]),
    set: (_, key: string, value) => (calls.push([key, value]), true),
  })
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls }
}

describe('toUnit', () => {
  it('maps pixels to 0–1000 integers, whatever the canvas size', () => {
    expect(toUnit(150, 300)).toBe(500)
    expect(toUnit(300, 600)).toBe(500)
    expect(toUnit(1, 3)).toBe(333)
  })

  it('clamps points dragged outside the canvas', () => {
    expect(toUnit(-20, 300)).toBe(0)
    expect(toUnit(320, 300)).toBe(1000)
  })
})

describe('addPoint', () => {
  it('drops points closer than MIN_STEP to the last one', () => {
    const pts = [500, 500]
    expect(addPoint(pts, 500 + MIN_STEP - 1, 500)).toBe(false)
    expect(addPoint(pts, 500 + MIN_STEP, 500)).toBe(true)
    expect(pts).toEqual([500, 500, 500 + MIN_STEP, 500])
  })
})

describe('drawAll', () => {
  it('puts every point at the same relative place at 300 px and 600 px wide', () => {
    const drawing: Drawing = [line(), { color: 3, size: 2, erase: true, pts: [0, 0, 250, 750, 1000, 1000] }]
    const small = recorder()
    const large = recorder()
    drawAll(small.ctx, drawing, 300, 400)
    drawAll(large.ctx, drawing, 600, 800)
    const doubled = small.calls.map(([k, ...v]) => [k, ...v.map((n) => (typeof n === 'number' ? n * 2 : n))])
    expect(large.calls.length).toBe(doubled.length)
    large.calls.forEach((call, i) =>
      call.forEach((v, j) => (typeof v === 'number' ? expect(v).toBeCloseTo(doubled[i][j] as number) : expect(v).toBe(doubled[i][j]))),
    )
    expect(small.calls).toContainEqual(['lineTo', 75, 300])
    const widths = small.calls.filter(([k]) => k === 'lineWidth').map(([, w]) => w as number)
    expect(widths[1]).toBeCloseTo((SIZES[2] * 300) / 1000)
  })

  it('erases with destination-out so undo can bring the ink back', () => {
    const { ctx, calls } = recorder()
    drawAll(ctx, [{ ...line(), erase: true }], 300, 400)
    expect(calls).toContainEqual(['globalCompositeOperation', 'destination-out'])
  })

  it('draws a tap as a dot', () => {
    const { ctx, calls } = recorder()
    drawAll(ctx, [{ ...line(), pts: [500, 500] }], 300, 400)
    const [, x0, y0] = calls.find(([k]) => k === 'moveTo')!
    const [, x1, y1] = calls.find(([k]) => k === 'lineTo')!
    expect([x0, y0]).toEqual([150, 200])
    // Chrome paints nothing for a zero-length segment, so the dot needs a sub-pixel one.
    expect(Math.hypot((x1 as number) - 150, (y1 as number) - 200)).toBeGreaterThan(0)
    expect(Math.hypot((x1 as number) - 150, (y1 as number) - 200)).toBeLessThan(0.1)
  })
})

describe('edit', () => {
  it('undoes one stroke at a time, erases included', () => {
    let d: Drawing = []
    d = edit(d, { type: 'add', stroke: line(0) })
    d = edit(d, { type: 'add', stroke: line(1) })
    d = edit(d, { type: 'add', stroke: { ...line(2), erase: true } })
    d = edit(d, { type: 'undo' })
    expect(d).toEqual([line(0), line(1)])
    expect(edit(edit(edit(d, { type: 'undo' }), { type: 'undo' }), { type: 'undo' })).toEqual([])
  })

  it('clears everything', () => {
    expect(edit([line(), line(1)], { type: 'clear' })).toEqual([])
  })
})

describe('parseDrawing', () => {
  it('round-trips through JSON', () => {
    const d: Drawing = [line(), { color: 7, size: 0, erase: true, pts: [0, 1000] }]
    expect(parseDrawing(JSON.parse(JSON.stringify(d)))).toEqual(d)
  })

  it.each([
    ['not an array', {}],
    ['colour out of range', [{ ...line(), color: 8 }]],
    ['size out of range', [{ ...line(), size: 3 }]],
    ['odd number of coordinates', [{ ...line(), pts: [1, 2, 3] }]],
    ['coordinate out of range', [{ ...line(), pts: [0, 1001] }]],
    ['fractional coordinate', [{ ...line(), pts: [0.5, 1] }]],
    ['missing erase', [{ color: 0, size: 0, pts: [0, 0] }]],
  ])('rejects %s', (_, v) => {
    expect(parseDrawing(v)).toBeNull()
  })
})
