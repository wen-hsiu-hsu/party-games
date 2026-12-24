import { Eraser, Trash2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { COLORS, SIZES } from './drawing'

const COLOR_NAMES = ['藍', '粉紅', '黑', '紅', '橘', '黃', '綠', '棕']
const SIZE_NAMES = ['細', '中', '粗']

type Props = {
  color: number
  size: number
  erase: boolean
  canUndo: boolean
  /** The pen panel (colours, sizes, eraser, clear) is open above the row. */
  open: boolean
  onOpen: (open: boolean) => void
  onColor: (color: number) => void
  onSize: (size: number) => void
  onErase: (erase: boolean) => void
  onUndo: () => void
  onClear: () => void
  onSubmit: () => void
}

const toggle = 'flex size-11 items-center justify-center rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring'
const boxed = 'h-13 shrink-0 rounded-lg border-2 border-foreground bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring'

function Dot({ size }: { size: number }) {
  return <span className="rounded-full bg-current" style={{ width: 6 + size * 7, height: 6 + size * 7 }} />
}

/** The row under the canvas: the pen (it opens the panel), undo and 送出. Everything else waits in the panel, off the canvas. */
export default function Toolbar(p: Props) {
  return (
    <div className="relative shrink-0">
      {p.open && (
        <div
          role="group"
          aria-label="畫筆設定"
          className="absolute inset-x-0 bottom-full mb-2 flex flex-col gap-1 rounded-lg border-2 border-foreground bg-background p-2"
        >
          <div className="grid grid-cols-8 justify-items-center">
            {COLORS.map((hex, i) => (
              <button
                key={hex}
                type="button"
                aria-label={COLOR_NAMES[i]}
                aria-pressed={!p.erase && p.color === i}
                className={toggle}
                onClick={() => {
                  p.onColor(i)
                  p.onOpen(false)
                }}
              >
                <span
                  className={cn(
                    'size-8 rounded-full border-2 border-transparent',
                    !p.erase && p.color === i && 'border-foreground ring-2 ring-background ring-inset',
                  )}
                  style={{ backgroundColor: hex }}
                />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            {SIZES.map((w, i) => (
              <button
                key={w}
                type="button"
                aria-label={SIZE_NAMES[i]}
                aria-pressed={p.size === i}
                className={cn(toggle, p.size === i && 'bg-foreground text-background')}
                onClick={() => p.onSize(i)}
              >
                <Dot size={i} />
              </button>
            ))}
            <button
              type="button"
              aria-label="橡皮擦"
              aria-pressed={p.erase}
              className={cn(toggle, p.erase && 'bg-foreground text-background')}
              onClick={() => p.onErase(!p.erase)}
            >
              <Eraser className="size-6" aria-hidden="true" />
            </button>
            <span className="flex-1" />
            <Button variant="ghost" size="icon" aria-label="清空" disabled={!p.canUndo} onClick={p.onClear}>
              <Trash2 className="size-6" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="畫筆"
          aria-expanded={p.open}
          className={cn(boxed, 'flex items-center gap-2 px-3')}
          onClick={() => p.onOpen(!p.open)}
        >
          {p.erase ? (
            <Eraser className="size-6" aria-hidden="true" />
          ) : (
            <span className="size-7 rounded-full" style={{ backgroundColor: COLORS[p.color] }} />
          )}
          <Dot size={p.size} />
        </button>
        <button
          type="button"
          aria-label="復原"
          disabled={!p.canUndo}
          className={cn(boxed, 'flex w-13 items-center justify-center disabled:opacity-40')}
          onClick={p.onUndo}
        >
          <Undo2 className="size-6" aria-hidden="true" />
        </button>
        <Button variant="pop" size="lg" className="h-13 flex-1 text-xl" onClick={p.onSubmit}>
          送出
        </Button>
      </div>
    </div>
  )
}
