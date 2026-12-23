import { useEffect, useState, type Dispatch } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { beep, endTone } from './audio'
import type { RoundAction, RoundState } from './round'
import { useWakeLock } from './useWakeLock'

type Props = {
  round: Extract<RoundState, { phase: 'playing' }>
  dispatch: Dispatch<RoundAction>
}

export default function Playing({ round, dispatch }: Props) {
  const [now, setNow] = useState(() => Date.now())
  const remaining = Math.max(0, Math.ceil((round.endsAt - now) / 1000))

  useWakeLock()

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

  return (
    <main className="flex flex-1 flex-col gap-4 py-2">
      <header className="flex items-center justify-between">
        <p
          role="timer"
          className={cn('text-5xl font-bold tabular-nums', remaining <= 5 && 'text-destructive')}
        >
          {remaining}
          <span className="ml-1 text-xl font-medium text-muted-foreground">秒</span>
        </p>
        <Button variant="ghost" onClick={() => dispatch({ type: 'timeUp' })}>
          結束
        </Button>
      </header>

      <div className="flex flex-1 items-center justify-center py-6 text-center">
        <p className="text-[clamp(3.5rem,22vw,7rem)] leading-tight font-bold break-words text-balance">
          {round.deck[round.index]}
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <Button
          size="lg"
          className="h-20 bg-success text-2xl font-bold text-success-foreground hover:bg-success/90"
          onClick={() => dispatch({ type: 'correct' })}
        >
          答對
        </Button>
        <Button
          size="lg"
          variant="secondary"
          className="h-16"
          disabled={round.skipsLeft === 0}
          onClick={() => dispatch({ type: 'skip' })}
        >
          跳過（剩 {round.skipsLeft} 次）
        </Button>
      </div>
    </main>
  )
}
