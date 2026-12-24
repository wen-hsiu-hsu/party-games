import { useEffect, useEffectEvent, useReducer, useState } from 'react'
import { cn } from '@/lib/utils'
import Canvas from './Canvas'
import { loadDraft, saveDraft, saveSent } from './draft'
import { edit, type Drawing } from './drawing'
import { slotOf, type Task } from './game'
import Offline from './Offline'
import type { Player } from './player'
import type { RoomCode } from './roomCode'
import Toolbar from './Toolbar'

const LATE_SECONDS = 10

type Props = {
  /** `endsAt` is on this phone's clock. */
  task: Task
  /** How many players have handed in this step, as the host last said. */
  submitted: number
  /** Everyone in the game, to say who is offline while this phone waits. */
  players: readonly Player[]
  /** So the unsent drawing survives a reload, and a page handed in can be sent again to a host that takes over. */
  room: RoomCode
  onSubmit: (drawing: Drawing) => void
}

/**
 * What the player has to go on, in the band above the canvas. Writing a prompt has nothing to go on.
 * A picture to guess is the point of the step, so it gets more room than a handwritten prompt to draw.
 */
function Above({ task }: { task: Task }) {
  if (task.kind === 'write') return <p className="min-w-0 text-base font-display font-black">寫一個字或一句話，讓下一個人畫出來</p>
  const { show } = task
  if (show.kind === 'word') {
    return (
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">畫出這個</p>
        <p data-testid="prompt-word" className="misprint text-3xl leading-tight font-display font-black break-words">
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
    <div className="flex min-w-0 items-center gap-3">
      <div className={cn('relative shrink-0', task.kind === 'guess' ? 'w-30' : 'w-21')}>
        <Canvas drawing={show.drawing} label={task.step === 0 ? '題目' : undefined} className="mx-0 max-w-none" />
        {blank && <p className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">空白</p>}
      </div>
      <p className="text-base font-display font-black">{text}</p>
    </div>
  )
}

/** One step on one phone, or writing a prompt. Mount it with `key={slotOf(task)}` so each starts with a clean canvas. */
export default function Step({ task, submitted, players, room, onSubmit }: Props) {
  const slot = slotOf(task)
  const [drawing, dispatch] = useReducer(edit, room, (r) => loadDraft(r, slot))
  const [color, setColor] = useState(0)
  const [size, setSize] = useState(1)
  const [erase, setErase] = useState(false)
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(task.sent)
  const [now, setNow] = useState(Date.now)
  // The lines drain from full over the time left when the step reached this phone.
  const [startMs] = useState(() => Math.max(0, task.endsAt - Date.now()))
  const remaining = Math.max(0, Math.ceil((task.endsAt - now) / 1000))
  const late = remaining <= LATE_SECONDS

  function submit() {
    if (sent) return
    setSent(true)
    saveSent(room, slot, drawing)
    onSubmit(drawing)
  }

  useEffect(() => {
    saveDraft(room, slot, drawing)
  }, [room, slot, drawing])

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

  // Exactly the small viewport: the browser's bars can show or hide, and 送出 stays on screen and the canvas keeps its size.
  return (
    <main className="fixed inset-x-0 top-0 mx-auto flex h-svh w-full max-w-md flex-col gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] landscape:max-w-3xl">
      {line}
      <header className="flex shrink-0 items-center justify-between gap-3">
        {sent ? <span /> : <Above task={task} />}
        <div className="shrink-0 text-right">
          <p className="text-sm font-display font-black">
            {task.kind === 'write' ? '寫題目' : `第 ${task.step + 1} / ${task.total} 步 · ${task.kind === 'draw' ? '畫' : '猜'}`}
          </p>
          <p role="timer" className={cn('text-4xl leading-none font-display font-black tabular-nums', late && 'text-[var(--pop)]')}>
            {remaining}
            <span className="sr-only">秒</span>
          </p>
        </div>
      </header>

      {sent ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <p className="stamp text-3xl">已送出</p>
          <p role="status" className="text-xl font-display font-black tabular-nums">
            等其他人… {submitted} / {task.players}
          </p>
          <Offline players={players} />
        </div>
      ) : (
        <>
          {/* The canvas keeps the game's 3:4 shape and takes the largest box that fits; touching it closes the pen panel. */}
          <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size]" onPointerDownCapture={() => setOpen(false)}>
            <Canvas
              drawing={drawing}
              pen={{ color, size, erase, onStroke: (stroke) => dispatch({ type: 'add', stroke }) }}
              className="mx-0 w-[min(100cqw,calc(100cqh*3/4))] max-w-none"
            />
          </div>
          <Toolbar
            color={color}
            size={size}
            erase={erase}
            canUndo={drawing.length > 0}
            open={open}
            onOpen={setOpen}
            onColor={(c) => {
              setColor(c)
              setErase(false)
            }}
            onSize={setSize}
            onErase={setErase}
            onUndo={() => dispatch({ type: 'undo' })}
            onClear={() => dispatch({ type: 'clear' })}
            onSubmit={submit}
          />
        </>
      )}
      {line}
    </main>
  )
}
