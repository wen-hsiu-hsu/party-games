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
  onColor: (color: number) => void
  onSize: (size: number) => void
  onErase: (erase: boolean) => void
  onUndo: () => void
  onClear: () => void
}

const toggle = 'flex size-11 items-center justify-center rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring'

export default function Toolbar({ color, size, erase, canUndo, onColor, onSize, onErase, onUndo, onClear }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-8 justify-items-center">
        {COLORS.map((hex, i) => (
          <button
            key={hex}
            type="button"
            aria-label={COLOR_NAMES[i]}
            aria-pressed={!erase && color === i}
            className={toggle}
            onClick={() => onColor(i)}
          >
            <span
              className={cn(
                'size-8 rounded-full border-2 border-transparent',
                !erase && color === i && 'border-foreground ring-2 ring-background ring-inset',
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
            aria-pressed={size === i}
            className={cn(toggle, size === i && 'bg-foreground text-background')}
            onClick={() => onSize(i)}
          >
            <span className="rounded-full bg-current" style={{ width: 6 + i * 7, height: 6 + i * 7 }} />
          </button>
        ))}
        <button
          type="button"
          aria-label="橡皮擦"
          aria-pressed={erase}
          className={cn(toggle, erase && 'bg-foreground text-background')}
          onClick={() => onErase(!erase)}
        >
          <Eraser className="size-6" aria-hidden="true" />
        </button>
        <span className="flex-1" />
        <Button variant="ghost" size="icon" aria-label="復原" disabled={!canUndo} onClick={onUndo}>
          <Undo2 className="size-6" aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="清空" disabled={!canUndo} onClick={onClear}>
          <Trash2 className="size-6" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
