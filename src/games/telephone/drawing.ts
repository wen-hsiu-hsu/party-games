// Strokes are stored in units of 0–1000 on both axes of a fixed 3:4 canvas, so every phone redraws the same picture.
export type Stroke = { color: number; size: number; erase: boolean; pts: number[] }
export type Drawing = Stroke[]

export const UNIT = 1000
export const ASPECT = 3 / 4

// Ink blue and fluorescent pink from the theme, then six colours that stay distinct from them and each other.
export const COLORS = ['#2b4596', '#ff48b0', '#1f1a17', '#e5352b', '#f28c18', '#f5c518', '#2e9d4f', '#8a5a33']
// Line widths in units of the canvas width.
export const SIZES = [8, 20, 48]
// Skipping points closer than this keeps a 90-second doodle small without visible corners.
export const MIN_STEP = 4

export function toUnit(px: number, length: number): number {
  return Math.min(UNIT, Math.max(0, Math.round((px / length) * UNIT)))
}

// Appends a point unless it is too close to the last one. Mutates pts: it belongs to the stroke being drawn.
export function addPoint(pts: number[], x: number, y: number): boolean {
  const n = pts.length
  if (n >= 2 && Math.hypot(x - pts[n - 2], y - pts[n - 1]) < MIN_STEP) return false
  pts.push(x, y)
  return true
}

type Pen = Pick<
  CanvasRenderingContext2D,
  'beginPath' | 'moveTo' | 'lineTo' | 'stroke' | 'globalCompositeOperation' | 'strokeStyle' | 'lineWidth' | 'lineCap' | 'lineJoin'
>

// Draws pts[from…] of one stroke. from > 0 continues a stroke already on the canvas from its previous point.
export function drawStroke(ctx: Pen, s: Stroke, width: number, height: number, from = 0): void {
  const start = Math.max(0, from - 2)
  if (s.pts.length < 2 || start >= s.pts.length) return
  const k = width / UNIT
  const kh = height / UNIT
  ctx.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over'
  ctx.strokeStyle = COLORS[s.color]
  ctx.lineWidth = SIZES[s.size] * k
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(s.pts[start] * k, s.pts[start + 1] * kh)
  // Chrome paints nothing for a zero-length segment, so a tap gets a tiny one to leave a dot.
  if (s.pts.length === 2) ctx.lineTo(s.pts[0] * k + 0.01, s.pts[1] * kh)
  for (let i = start + 2; i < s.pts.length; i += 2) ctx.lineTo(s.pts[i] * k, s.pts[i + 1] * kh)
  ctx.stroke()
}

export function drawAll(ctx: Pen, drawing: Drawing, width: number, height: number): void {
  for (const s of drawing) drawStroke(ctx, s, width, height)
}

const isUnit = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= UNIT
const isIndex = (n: unknown, length: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < length

function isStroke(v: unknown): v is Stroke {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  return (
    isIndex(s.color, COLORS.length) &&
    isIndex(s.size, SIZES.length) &&
    typeof s.erase === 'boolean' &&
    Array.isArray(s.pts) &&
    s.pts.length >= 2 &&
    s.pts.length % 2 === 0 &&
    s.pts.every(isUnit)
  )
}

// Drawings arrive from other phones, so check every field once here and trust the type afterwards.
export function parseDrawing(v: unknown): Drawing | null {
  return Array.isArray(v) && v.every(isStroke) ? v : null
}

export type Edit = { type: 'add'; stroke: Stroke } | { type: 'undo' } | { type: 'clear' }

export function edit(drawing: Drawing, e: Edit): Drawing {
  switch (e.type) {
    case 'add':
      return [...drawing, e.stroke]
    case 'undo':
      return drawing.slice(0, -1)
    case 'clear':
      return []
  }
}
