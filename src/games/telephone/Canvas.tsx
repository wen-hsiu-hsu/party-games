import { useEffect, useRef, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'
import { addPoint, drawAll, drawStroke, toUnit, type Drawing, type Stroke } from './drawing'

type Box = { width: number; height: number }

function repaint(canvas: HTMLCanvasElement | null, drawing: Drawing, box: Box) {
  const ctx = canvas?.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, box.width, box.height)
  drawAll(ctx, drawing, box.width, box.height)
}

export type Pen = { color: number; size: number; erase: boolean; onStroke: (stroke: Stroke) => void }

/** Without a pen the canvas only shows `drawing`. `className` sizes the frame. `label` names a view-only canvas. */
type Props = { drawing: Drawing; pen?: Pen; className?: string; label?: string }

export default function Canvas({ drawing, pen, className, label }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawingRef = useRef(drawing)
  const box = useRef<Box>({ width: 0, height: 0 })
  const active = useRef<{ pointerId: number; stroke: Stroke } | null>(null)
  // The stroke just handed to onStroke. It is already on the canvas, so its arrival in drawing needs no repaint.
  const committed = useRef<Stroke | null>(null)

  function context() {
    return canvasRef.current?.getContext('2d') ?? null
  }

  useEffect(() => {
    drawingRef.current = drawing
    const skip = committed.current !== null && drawing.at(-1) === committed.current
    committed.current = null
    // Repainting a large drawing on every pen lift showed up as a long frame, so only repaint for undo, clear or new content.
    if (!skip) repaint(canvasRef.current, drawing, box.current)
  }, [drawing])

  // Size the backing store to the element in device pixels, and redraw from strokes whenever it changes (rotation included).
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      box.current = { width, height }
      canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0)
      repaint(canvas, drawingRef.current, box.current)
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  function point(e: { clientX: number; clientY: number }) {
    const rect = canvasRef.current!.getBoundingClientRect()
    return [toUnit(e.clientX - rect.left, rect.width), toUnit(e.clientY - rect.top, rect.height)] as const
  }

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    // A second finger, or a mouse button other than the main one, does not start another stroke.
    if (!pen || active.current || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const [x, y] = point(e)
    const stroke: Stroke = { color: pen.color, size: pen.size, erase: pen.erase, pts: [x, y] }
    active.current = { pointerId: e.pointerId, stroke }
    const ctx = context()
    if (ctx) drawStroke(ctx, stroke, box.current.width, box.current.height)
  }

  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    const a = active.current
    if (!a || a.pointerId !== e.pointerId) return
    const from = a.stroke.pts.length
    // Coalesced events carry the points the browser merged between frames, so fast lines stay smooth.
    // The list is empty where the API is missing or the event is synthetic; fall back to the event itself.
    const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const c of coalesced.length ? coalesced : [e.nativeEvent]) {
      const [x, y] = point(c)
      addPoint(a.stroke.pts, x, y)
    }
    const ctx = context()
    if (ctx && a.stroke.pts.length > from) drawStroke(ctx, a.stroke, box.current.width, box.current.height, from)
  }

  function onPointerEnd(e: PointerEvent<HTMLCanvasElement>) {
    const a = active.current
    if (!a || a.pointerId !== e.pointerId) return
    active.current = null
    committed.current = a.stroke
    pen?.onStroke(a.stroke)
  }

  return (
    // The border sits on the wrapper so the canvas box and its pointer coordinates match exactly.
    <div
      className={cn(
        'mx-auto aspect-[3/4] w-full max-w-[calc(65dvh*3/4)] overflow-hidden rounded-sm border-2 border-foreground bg-card',
        className,
      )}
    >
      <canvas
        ref={canvasRef}
        aria-label={pen ? '畫布' : (label ?? '上一頁')}
        className="block size-full touch-none select-none [-webkit-touch-callout:none]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      />
    </div>
  )
}
