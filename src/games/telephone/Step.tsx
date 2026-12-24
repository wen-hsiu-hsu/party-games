import { useEffect, useEffectEvent, useReducer, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import Canvas from './Canvas'
import { edit, type Drawing } from './drawing'
import type { Task } from './game'
import Toolbar from './Toolbar'

const LATE_SECONDS = 10

type Props = {
  /** `endsAt` is on this phone's clock. */
  task: Task
  /** How many players have handed in this step, as the host last said. */
  submitted: number
  onSubmit: (drawing: Drawing) => void
}

/** What the player has to go on, above the canvas. Writing a prompt has nothing to go on. */
function Above({ task }: { task: Task }) {
  if (task.kind === 'write') return <p className="text-lg">寫一個字或一句話，讓下一個人畫出來</p>
  const { show } = task
  if (show.kind === 'word') {
    return (
      <div>
        <p className="text-lg">畫出這個</p>
        <p data-testid="prompt-word" className="misprint text-5xl font-display font-black break-words">
          {show.word}
        </p>
      </div>
    )
  }
  const blank = show.drawing.length === 0
  // Step 0 only shows a picture when its owner wrote the prompt by hand.
  const text =
    task.step === 0
      ? blank
        ? '題目是空白，想畫什麼都可以'
        : '把左邊寫的題目畫出來'
      : task.kind === 'guess'
        ? '這是什麼？把答案寫在下面的畫布上'
        : '把左邊寫的答案畫出來'
  return (
    <div className="flex items-start gap-3">
      <div className="relative w-1/3 shrink-0">
        <Canvas drawing={show.drawing} label={task.step === 0 ? '題目' : undefined} className="mx-0" />
        {blank && <p className="absolute inset-0 flex items-center justify-center text-muted-foreground">空白</p>}
      </div>
      <p className="text-lg font-display font-black">{text}</p>
    </div>
  )
}

/** One step on one phone, or writing a prompt. Mount it with `key={slotOf(task)}` so each starts with a clean canvas. */
export default function Step({ task, submitted, onSubmit }: Props) {
  const [drawing, dispatch] = useReducer(edit, [])
  const [color, setColor] = useState(0)
  const [size, setSize] = useState(1)
  const [erase, setErase] = useState(false)
  const [sent, setSent] = useState(false)
  const [now, setNow] = useState(Date.now)
  // The lines drain from full over the time left when the step reached this phone.
  const [startMs] = useState(() => Math.max(0, task.endsAt - Date.now()))
  const remaining = Math.max(0, Math.ceil((task.endsAt - now) / 1000))
  const late = remaining <= LATE_SECONDS

  function submit() {
    if (sent) return
    setSent(true)
    onSubmit(drawing)
  }

  // Time up hands in whatever is on the canvas, blank included.
  const timeUp = useEffectEvent(submit)
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250)
    const deadline = setTimeout(timeUp, task.endsAt - Date.now())
    return () => {
      clearInterval(tick)
      clearTimeout(deadline)
    }
  }, [task.endsAt])

  const line = (
    <div aria-hidden="true" className="h-1 shrink-0 bg-foreground/12">
      <div
        className={cn('h-full transition-colors duration-300', late ? 'bg-[var(--pop)]' : 'bg-foreground')}
        style={{ animation: `drain ${startMs}ms linear forwards` }}
      />
    </div>
  )

  const big = task.kind === 'write' || task.show.kind === 'word'
  return (
    <main className="flex flex-1 flex-col gap-3 py-2">
      {line}
      <header className="flex items-baseline justify-between gap-3">
        <p className="text-lg font-display font-black">
          {task.kind === 'write' ? '寫題目' : `第 ${task.step + 1} / ${task.total} 步 · ${task.kind === 'draw' ? '畫' : '猜'}`}
        </p>
        <p role="timer" className={cn('text-4xl font-display font-black tabular-nums', late && 'text-[var(--pop)]')}>
          {remaining}
          <span className="sr-only">秒</span>
        </p>
      </header>

      {sent ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <p className="stamp text-3xl">已送出</p>
          <p role="status" className="text-xl font-display font-black tabular-nums">
            等其他人… {submitted} / {task.players}
          </p>
        </div>
      ) : (
        <>
          <Above task={task} />
          <Canvas
            drawing={drawing}
            pen={{ color, size, erase, onStroke: (stroke) => dispatch({ type: 'add', stroke }) }}
            className={big ? 'max-w-[calc(50dvh*3/4)]' : 'max-w-[calc(42dvh*3/4)]'}
          />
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
          <Button variant="pop" size="lg" className="h-14 w-full text-xl" onClick={submit}>
            送出
          </Button>
        </>
      )}
      <span className="mt-auto" />
      {line}
    </main>
  )
}
