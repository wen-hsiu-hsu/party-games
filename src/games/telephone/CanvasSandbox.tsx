import { useReducer, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'
import Canvas from './Canvas'
import { edit } from './drawing'
import Toolbar from './Toolbar'

// Dev-only page to try the canvas before the game flow exists. T5 replaces it.
export default function CanvasSandbox() {
  const [drawing, dispatch] = useReducer(edit, [])
  const [color, setColor] = useState(0)
  const [size, setSize] = useState(1)
  const [erase, setErase] = useState(false)
  const bytes = new TextEncoder().encode(JSON.stringify(drawing)).length

  return (
    <main className="flex flex-1 flex-col gap-3 py-2">
      <header className="flex items-center gap-1">
        <Link
          to="/"
          aria-label="回首頁"
          className="flex size-11 items-center justify-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronLeft className="size-6" aria-hidden="true" />
        </Link>
        <h1 className="misprint text-4xl font-display font-black">畫布</h1>
      </header>
      <Canvas drawing={drawing} color={color} size={size} erase={erase} onStroke={(stroke) => dispatch({ type: 'add', stroke })} />
      <Toolbar
        color={color}
        size={size}
        erase={erase}
        canUndo={drawing.length > 0}
        onColor={(c) => {
          setColor(c)
          setErase(false)
        }}
        onSize={setSize}
        onErase={setErase}
        onUndo={() => dispatch({ type: 'undo' })}
        onClear={() => dispatch({ type: 'clear' })}
      />
      <p className="text-sm text-muted-foreground tabular-nums" data-testid="stats">
        {drawing.length} 筆 · {(bytes / 1024).toFixed(1)} KB
      </p>
    </main>
  )
}
