import { useEffect, useState, type Dispatch } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { beep, correctTone, deniedTone, endTone, skipTone } from './audio'
import type { RoundAction, RoundState } from './round'
import { useTilt } from './useTilt'

const FLASH_MS = 500

type Answer = 'correct' | 'skip'

type Props = {
  round: Extract<RoundState, { phase: 'playing' }>
  dispatch: Dispatch<RoundAction>
  active: boolean
}

export default function Playing({ round, dispatch, active }: Props) {
  const [now, setNow] = useState(() => Date.now())
  const [flash, setFlash] = useState<Answer | null>(null)
  const remaining = Math.max(0, Math.ceil((round.endsAt - now) / 1000))

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (remaining === 0) {
      endTone()
      dispatch({ type: 'timeUp' })
    } else if (remaining <= 5) {
      beep()
    }
  }, [remaining, dispatch])

  useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(null), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flash])

  function answer(kind: Answer) {
    if (flash || !active) return
    if (kind === 'skip' && round.skipsLeft === 0) {
      deniedTone()
      return
    }
    dispatch({ type: kind })
    if (kind === 'correct') correctTone()
    else skipTone()
    setFlash(kind)
  }

  useTilt((tilt) => answer(tilt === 'down' ? 'correct' : 'skip'))

  return (
    <main className="relative h-full overflow-hidden select-none">
      <button
        type="button"
        onClick={() => answer('correct')}
        className="absolute inset-y-0 left-0 flex w-1/2 items-end justify-center border-r border-border bg-success/10 pb-4 text-xl font-bold text-success/80"
      >
        答對
      </button>
      <button
        type="button"
        onClick={() => answer('skip')}
        className="absolute inset-y-0 right-0 flex w-1/2 items-end justify-center bg-orange-400/10 pb-4 text-xl font-bold text-orange-300/80"
      >
        跳過
      </button>

      <div className="pointer-events-none relative flex h-full flex-col px-[max(1rem,env(safe-area-inset-left))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-14">
        <header className="flex items-start justify-between gap-3">
          <p
            role="timer"
            className={cn('text-5xl font-bold tabular-nums', remaining <= 5 && 'text-destructive')}
          >
            {remaining}
            <span className="ml-1 text-xl font-medium text-muted-foreground">秒</span>
          </p>
          <p className="pt-2 text-lg font-medium text-muted-foreground">剩 {round.skipsLeft} 次跳過</p>
          <Button
            variant="secondary"
            size="sm"
            className="pointer-events-auto"
            onClick={() => dispatch({ type: 'timeUp' })}
          >
            結束
          </Button>
        </header>

        <div className="flex flex-1 items-center justify-center text-center">
          <p className="text-[clamp(3rem,min(14vw,30vh),9rem)] leading-tight font-bold break-words text-balance">
            {round.deck[round.index]}
          </p>
        </div>
      </div>

      {flash && (
        <div
          role="status"
          className={cn(
            'absolute inset-0 flex items-center justify-center text-[min(24vw,40vh)] font-bold',
            flash === 'correct'
              ? 'bg-success text-success-foreground'
              : 'bg-orange-500 text-orange-950',
          )}
        >
          {flash === 'correct' ? '答對' : '跳過'}
        </div>
      )}
    </main>
  )
}
